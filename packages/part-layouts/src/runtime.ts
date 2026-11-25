/**
 * Layout & Regions runtime controller (`plugins/layout/runtime.ts`, Browser R5 / Parts R3): Manages
 * named regions (`header`, `sidebar`, `main`, `aside`, `footer`), persisted pixel sizes
 * (`localStorage` key `partom:layout:<layoutId>`), collapsible state, drawer overlay mode, and `F6`
 * / `Shift+F6` keyboard focus cycling across visible registered regions.
 */
import {
  LayoutRegionId,
  mapToNumberRecord,
  orderFocusableRegions,
  orderRegisteredRegions,
  RegionFocusKeyListener,
  resolveActiveRegionIndex,
  sameStringList,
  setToCollapsedRecord,
  syncRegionFocusAttributes
} from './focus.ts'
import {
  clampPixelWidth,
  readPersistedLayout,
  storageKeyForLayout,
  writePersistedLayout
} from './storage.ts'

export {
  LayoutContext,
  useLayoutController,
  useLayoutSnapshot,
  useOptionalLayoutController
} from './context.ts'
export {
  LAYOUT_REGION_ORDER,
  LayoutRegionId,
  RegionFocusKeyListener,
  type IRegionFocusTarget
} from './focus.ts'
export {
  createLayoutError,
  LAYOUT_ERROR_SOURCE,
  LAYOUT_STORAGE_PREFIX,
  LayoutErrorCode,
  storageKeyForLayout,
  type IPersistedLayoutState
} from './storage.ts'

/** Default sidebar width in pixels when unspecified. */
export const DEFAULT_SIDEBAR_WIDTH = 240
/** Default minimum sidebar width in pixels when unspecified. */
export const DEFAULT_MIN_SIDEBAR_WIDTH = 140
/** Default maximum sidebar width in pixels when unspecified. */
export const DEFAULT_MAX_SIDEBAR_WIDTH = 420
/** Default aside width in pixels when unspecified. */
export const DEFAULT_ASIDE_WIDTH = 220

/** Configuration options accepted by `LayoutController` and `createLayoutController`. */
export type ILayoutControllerOptions = {
  readonly layoutId?: string
  readonly defaultSidebarWidth?: number
  readonly minSidebarWidth?: number
  readonly maxSidebarWidth?: number
  readonly defaultSizes?: Readonly<Record<string, number>>
  readonly defaultCollapsed?: readonly string[]
  readonly drawerMode?: boolean
  readonly defaultDrawerOpen?: boolean
}

/** Immutable reactive snapshot emitted by `LayoutController` for React consumers. */
export type ILayoutSnapshot = {
  readonly layoutId: string
  readonly sidebarWidth: number
  readonly minSidebarWidth: number
  readonly maxSidebarWidth: number
  readonly sizes: Readonly<Record<string, number>>
  readonly collapsed: Readonly<Record<string, boolean>>
  readonly drawerMode: boolean
  readonly drawerOpen: boolean
  readonly focusedRegion: string | null
  readonly registeredRegions: readonly string[]
}

/**
 * Manages named layout regions, persisted pixel dimensions, collapsible state, drawer overlay
 * state, and `F6` / `Shift+F6` keyboard focus traversal for one workspace layout (`layoutId`).
 */
export class LayoutController {
  /** Logical layout identifier used to namespace persisted state. */
  readonly #layoutId: string
  /** Canonical `localStorage` key (`partom:layout:<layoutId>`). */
  readonly #storageKey: string
  /** Minimum allowed sidebar width in pixels. */
  #minSidebarWidth: number
  /** Maximum allowed sidebar width in pixels. */
  #maxSidebarWidth: number
  /** Default sidebar width in pixels when not persisted. */
  #defaultSidebarWidth: number
  /** Per-region pixel widths keyed by region identifier. */
  readonly #sizes = new Map<string, number>()
  /** Set of currently collapsed region identifiers. */
  readonly #collapsed = new Set<string>()
  /** Whether mobile/drawer presentation mode is enabled. */
  #drawerMode: boolean
  /** Whether the sidebar drawer overlay is currently open. */
  #drawerOpen: boolean
  /** Currently focused region identifier, or `null` when none is focused. */
  #focusedRegion: string | null = null
  /** Live DOM elements registered per region identifier for focus management. */
  readonly #regionElements = new Map<string, HTMLElement>()
  /** Active reactive snapshot subscribers. */
  readonly #listeners = new Set<() => void>()
  /** Cached immutable snapshot returned by `getSnapshot()`. */
  #snapshot: ILayoutSnapshot

  /** Initializes layout dimensions and collapsed/drawer state, hydrating from `localStorage`. */
  constructor(options: ILayoutControllerOptions = {}) {
    this.#layoutId =
      options.layoutId !== undefined && options.layoutId.trim().length > 0
        ? options.layoutId.trim()
        : 'default'
    this.#storageKey = storageKeyForLayout(this.#layoutId)
    this.#minSidebarWidth = options.minSidebarWidth ?? DEFAULT_MIN_SIDEBAR_WIDTH
    this.#maxSidebarWidth = options.maxSidebarWidth ?? DEFAULT_MAX_SIDEBAR_WIDTH
    this.#defaultSidebarWidth = clampPixelWidth(
      options.defaultSidebarWidth ?? DEFAULT_SIDEBAR_WIDTH,
      this.#minSidebarWidth,
      this.#maxSidebarWidth
    )
    this.#drawerMode = options.drawerMode ?? false
    this.#drawerOpen = options.defaultDrawerOpen ?? false
    this.#sizes.set(LayoutRegionId.sidebar, this.#defaultSidebarWidth)
    this.#sizes.set(LayoutRegionId.aside, DEFAULT_ASIDE_WIDTH)
    this.#applyDefaultsAndStorage(options)
    this.#snapshot = this.#buildSnapshot()
  }

  /**
   * Subscribes `listener` to layout snapshot changes and returns an idempotent unsubscribe
   * disposer.
   */
  subscribe = (listener: () => void): (() => void) => this.#addListener(listener)

  /** Returns the current immutable `ILayoutSnapshot` for `useSyncExternalStore`. */
  getSnapshot = (): ILayoutSnapshot => this.#snapshot

  /** Updates mutable configuration bounds and drawer mode when host component props change. */
  updateConfig(
    options: Pick<
      ILayoutControllerOptions,
      'defaultSidebarWidth' | 'minSidebarWidth' | 'maxSidebarWidth' | 'drawerMode'
    >
  ): void {
    /** Next minimum sidebar width bound. */
    const nextMin = options.minSidebarWidth ?? this.#minSidebarWidth
    /** Next maximum sidebar width bound. */
    const nextMax = options.maxSidebarWidth ?? this.#maxSidebarWidth
    /** Next default sidebar width clamped to bounds. */
    const nextDefault = clampPixelWidth(
      options.defaultSidebarWidth ?? this.#defaultSidebarWidth,
      nextMin,
      nextMax
    )
    /** Next drawer mode flag. */
    const nextDrawerMode = options.drawerMode ?? this.#drawerMode
    /** Current sidebar width re-clamped to updated bounds. */
    const currentSidebar = this.#sizes.get(LayoutRegionId.sidebar) ?? nextDefault
    /** Re-clamped sidebar width inside `[nextMin, nextMax]`. */
    const clampedSidebar = clampPixelWidth(currentSidebar, nextMin, nextMax)
    /** True when any observable snapshot field changed. */
    const changed =
      nextMin !== this.#minSidebarWidth ||
      nextMax !== this.#maxSidebarWidth ||
      nextDrawerMode !== this.#drawerMode ||
      clampedSidebar !== currentSidebar
    this.#minSidebarWidth = nextMin
    this.#maxSidebarWidth = nextMax
    this.#defaultSidebarWidth = nextDefault
    this.#drawerMode = nextDrawerMode
    this.#sizes.set(LayoutRegionId.sidebar, clampedSidebar)
    if (changed) this.#commit(false)
  }

  /** Returns the current pixel width of `regionId`, falling back to `fallback` or defaults. */
  getSize(regionId: string, fallback?: number): number {
    /** Stored pixel size for `regionId`, if recorded. */
    const stored = this.#sizes.get(regionId)
    if (stored !== undefined) return stored
    if (fallback !== undefined) return Math.round(fallback)
    return regionId === LayoutRegionId.sidebar ? this.#defaultSidebarWidth : DEFAULT_ASIDE_WIDTH
  }

  /** Updates and persists the pixel width of `regionId`, returning the clamped width. */
  setSize(regionId: string, widthPx: number): number {
    /** Clamped pixel width for `regionId`. */
    const clamped =
      regionId === LayoutRegionId.sidebar
        ? this.#clampSidebar(widthPx)
        : Math.max(0, Math.round(Number.isFinite(widthPx) ? widthPx : 0))
    if (this.#sizes.get(regionId) === clamped) return clamped
    this.#sizes.set(regionId, clamped)
    this.#commit(true)
    return clamped
  }

  /** Adjusts the `sidebar` pixel width by `deltaPx`, persisting and returning the new width. */
  adjustSidebarWidth(deltaPx: number): number {
    return this.setSize(LayoutRegionId.sidebar, this.getSize(LayoutRegionId.sidebar) + deltaPx)
  }

  /** Returns true when `regionId` is currently collapsed. */
  isCollapsed(regionId: string): boolean {
    return this.#collapsed.has(regionId)
  }

  /** Sets the collapsed state of `regionId` and persists the update. */
  setCollapsed(regionId: string, collapsed: boolean): void {
    if (this.#collapsed.has(regionId) === collapsed) return
    if (collapsed) this.#collapsed.add(regionId)
    else this.#collapsed.delete(regionId)
    this.#commit(true)
  }

  /** Toggles the collapsed state of `regionId` (defaults to `'sidebar'`) and returns the new state. */
  toggleCollapsed(regionId: string = LayoutRegionId.sidebar): boolean {
    /** Inverted collapsed state for `regionId`. */
    const next = !this.#collapsed.has(regionId)
    this.setCollapsed(regionId, next)
    return next
  }

  /** Sets whether the sidebar drawer overlay is open and persists the state. */
  setDrawerOpen(open: boolean): void {
    if (this.#drawerOpen === open) return
    this.#drawerOpen = open
    this.#commit(true)
  }

  /** Toggles the sidebar drawer overlay open state and returns the new boolean. */
  toggleDrawer(): boolean {
    /** Inverted drawer open state. */
    const next = !this.#drawerOpen
    this.setDrawerOpen(next)
    return next
  }

  /**
   * Registers a live DOM element for `regionId` so `focusNextRegion` and `F6` can target it.
   * Returns a disposer removing that element registration on unmount.
   */
  registerRegionElement(regionId: string, element: HTMLElement | null): () => void {
    if (element === null) {
      this.#unregisterElement(regionId, undefined)
      return () => {
        /* no-op for null registration */
      }
    }
    /** Previous ordered region list for snapshot change detection. */
    const prevOrder = this.#snapshot.registeredRegions
    this.#regionElements.set(regionId, element)
    element.setAttribute('data-region-focused', this.#focusedRegion === regionId ? 'true' : 'false')
    if (!sameStringList(prevOrder, orderRegisteredRegions(this.#regionElements)))
      this.#commit(false)
    return () => {
      this.#unregisterElement(regionId, element)
    }
  }

  /** Updates the focused region marker without stealing DOM focus (e.g. from native `onFocus`). */
  markFocusedRegion(regionId: string | null): void {
    if (this.#focusedRegion === regionId) return
    this.#focusedRegion = regionId
    syncRegionFocusAttributes(this.#regionElements, this.#focusedRegion)
    this.#commit(false)
  }

  /**
   * Moves keyboard focus to the next (or previous when `reverse` is true) visible registered
   * region, setting `data-region-focused="true"` on the active region and invoking `el.focus()`.
   */
  focusNextRegion(reverse = false): string | null {
    /** Ordered list of currently focusable, visible region ids. */
    const focusable = orderFocusableRegions(
      this.#regionElements,
      this.#collapsed,
      this.#drawerMode,
      this.#drawerOpen
    )
    if (focusable.length === 0) return null
    /**
     * Current index in `focusable`, resolving activeElement fallback when `#focusedRegion` is
     * absent.
     */
    const currentIndex = resolveActiveRegionIndex(
      focusable,
      this.#focusedRegion,
      this.#regionElements
    )
    /** Next index wrapping smoothly around `[0, focusable.length)`. */
    const nextIndex =
      currentIndex < 0
        ? reverse
          ? focusable.length - 1
          : 0
        : (currentIndex + (reverse ? -1 : 1) + focusable.length) % focusable.length
    /** Target region identifier receiving focus. */
    const targetId = focusable[nextIndex]
    /** DOM element registered for `targetId`. */
    const targetEl = this.#regionElements.get(targetId)
    this.#focusedRegion = targetId
    syncRegionFocusAttributes(this.#regionElements, this.#focusedRegion)
    this.#commit(false)
    if (targetEl !== undefined) targetEl.focus()
    return targetId
  }

  /** Cycles focus to the next (or previous) visible registered region (alias for `focusNextRegion`). */
  cycleRegionFocus(reverse = false): string | null {
    return this.focusNextRegion(reverse)
  }

  /**
   * Attaches `F6` / `Shift+F6` keyboard navigation to `target` (defaults to `window`) and returns a
   * disposer.
   */
  attachKeyboard(target?: EventTarget): () => void {
    /** Active DOM listener instance scoped to this controller. */
    const listener = new RegionFocusKeyListener(this, target)
    return listener.dispose
  }

  /** Adds `listener` to `#listeners` and returns its unsubscribe disposer. */
  #addListener(listener: () => void): () => void {
    this.#listeners.add(listener)
    return () => {
      this.#listeners.delete(listener)
    }
  }

  /** Applies default sizes/collapsed lists and hydrates persisted `localStorage` overrides. */
  #applyDefaultsAndStorage(options: ILayoutControllerOptions): void {
    if (options.defaultSizes !== undefined) {
      for (const [id, width] of Object.entries(options.defaultSizes)) {
        if (typeof width === 'number' && Number.isFinite(width) && width >= 0) {
          this.#sizes.set(
            id,
            id === LayoutRegionId.sidebar ? this.#clampSidebar(width) : Math.round(width)
          )
        }
      }
    }
    if (options.defaultCollapsed !== undefined) {
      for (const id of options.defaultCollapsed) this.#collapsed.add(id)
    }
    /** Hydrated persisted payload from `localStorage` if available. */
    const persisted = readPersistedLayout(this.#storageKey)
    if (persisted.sizes !== undefined) {
      for (const [id, width] of Object.entries(persisted.sizes)) {
        this.#sizes.set(
          id,
          id === LayoutRegionId.sidebar ? this.#clampSidebar(width) : Math.round(width)
        )
      }
    }
    if (persisted.collapsed !== undefined) {
      for (const [id, isCollapsed] of Object.entries(persisted.collapsed)) {
        if (isCollapsed) this.#collapsed.add(id)
        else this.#collapsed.delete(id)
      }
    }
    if (persisted.drawerOpen !== undefined) this.#drawerOpen = persisted.drawerOpen
  }

  /** Clamps a sidebar width candidate to `[#minSidebarWidth, #maxSidebarWidth]`. */
  #clampSidebar(width: number): number {
    return clampPixelWidth(width, this.#minSidebarWidth, this.#maxSidebarWidth)
  }

  /**
   * Unregisters `regionId` if it matches `expected` (or unconditionally when `expected` is
   * omitted).
   */
  #unregisterElement(regionId: string, expected: HTMLElement | undefined): void {
    /** Currently registered element for `regionId`. */
    const current = this.#regionElements.get(regionId)
    if (current === undefined) return
    if (expected !== undefined && current !== expected) return
    this.#regionElements.delete(regionId)
    if (this.#focusedRegion === regionId) this.#focusedRegion = null
    this.#commit(false)
  }

  /** Builds a fresh immutable `ILayoutSnapshot` from current private state. */
  #buildSnapshot(): ILayoutSnapshot {
    return {
      layoutId: this.#layoutId,
      sidebarWidth: this.getSize(LayoutRegionId.sidebar, this.#defaultSidebarWidth),
      minSidebarWidth: this.#minSidebarWidth,
      maxSidebarWidth: this.#maxSidebarWidth,
      sizes: mapToNumberRecord(this.#sizes),
      collapsed: setToCollapsedRecord(this.#collapsed),
      drawerMode: this.#drawerMode,
      drawerOpen: this.#drawerOpen,
      focusedRegion: this.#focusedRegion,
      registeredRegions: orderRegisteredRegions(this.#regionElements)
    }
  }

  /** Rebuilds the snapshot, optionally persists to `localStorage`, and notifies subscribers. */
  #commit(persist: boolean): void {
    this.#snapshot = this.#buildSnapshot()
    if (persist) {
      writePersistedLayout(this.#storageKey, {
        sizes: this.#snapshot.sizes,
        collapsed: this.#snapshot.collapsed,
        drawerOpen: this.#snapshot.drawerOpen
      })
    }
    for (const listener of this.#listeners) listener()
  }
}

/** Alias preserving `LayoutStore` naming alongside `LayoutController`. */
export { LayoutController as LayoutStore }

/** Creates a new `LayoutController` instance for a named workspace layout. */
export function createLayoutController(options: ILayoutControllerOptions = {}): LayoutController {
  return new LayoutController(options)
}
