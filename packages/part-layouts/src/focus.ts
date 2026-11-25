/**
 * Focus traversal and `F6` / `Shift+F6` keyboard navigation helpers (`plugins/layout/focus.ts`):
 * Computes canonical O(n) region focus order without runtime sorting and attaches a zero-closure
 * `EventListenerObject` for global region focus cycling.
 */

/** Canonical named regions managed by `LayoutController`. */
export const LayoutRegionId = {
  header: 'header',
  sidebar: 'sidebar',
  main: 'main',
  aside: 'aside',
  footer: 'footer'
} as const

/** Union of canonical layout region identifiers. */
export type LayoutRegionId = keyof typeof LayoutRegionId

/** Compile-time fixed canonical region traversal order (5 entries; avoids runtime sorting). */
export const LAYOUT_REGION_ORDER: readonly LayoutRegionId[] = [
  'header',
  'sidebar',
  'main',
  'aside',
  'footer'
]

/** Compile-time fixed set of canonical region identifiers for O(1) membership checks. */
const CANONICAL_REGION_SET: ReadonlySet<string> = new Set(LAYOUT_REGION_ORDER)

/** Minimal controller surface required by `RegionFocusKeyListener`. */
export type IRegionFocusTarget = {
  focusNextRegion(reverse?: boolean): string | null
}

/**
 * DOM `EventListenerObject` wiring `F6` / `Shift+F6` keyboard navigation to `LayoutController`.
 * Uses `handleEvent` to avoid `bind` and nested closures on global listeners.
 */
export class RegionFocusKeyListener {
  /** Owning layout controller whose regions are cycled on `F6`. */
  readonly #controller: IRegionFocusTarget
  /** Event target where this listener is attached (`window`, `document`, or an element). */
  readonly #target: EventTarget | undefined

  /** Attaches the `keydown` listener on `target` when available. */
  constructor(controller: IRegionFocusTarget, target?: EventTarget) {
    this.#controller = controller
    this.#target = target ?? (typeof window !== 'undefined' ? window : undefined)
    if (this.#target !== undefined) {
      this.#target.addEventListener('keydown', this)
    }
  }

  /** Intercepts `F6` and `Shift+F6` key presses to cycle focus across visible regions. */
  handleEvent(event: Event): void {
    /** Narrowed keyboard event payload. */
    const keyEvent = event as KeyboardEvent
    if (keyEvent.key !== 'F6' || keyEvent.altKey || keyEvent.ctrlKey || keyEvent.metaKey) return
    keyEvent.preventDefault()
    this.#controller.focusNextRegion(keyEvent.shiftKey)
  }

  /** Removes the `keydown` listener from its target on cleanup. */
  dispose = (): void => {
    if (this.#target !== undefined) {
      this.#target.removeEventListener('keydown', this)
    }
  }
}

/**
 * Returns registered region ids in canonical order followed by custom ids in insertion order
 * (O(n)).
 */
export function orderRegisteredRegions(
  regionElements: ReadonlyMap<string, HTMLElement>
): readonly string[] {
  /** Ordered region identifier output list. */
  const ordered: string[] = []
  /* Bounded by compile-time 5-element LAYOUT_REGION_ORDER constant. */
  for (const id of LAYOUT_REGION_ORDER) {
    if (regionElements.has(id)) ordered.push(id)
  }
  for (const id of regionElements.keys()) {
    if (!CANONICAL_REGION_SET.has(id)) ordered.push(id)
  }
  return ordered
}

/** Returns visible, connected registered regions eligible for keyboard focus cycling (O(n)). */
export function orderFocusableRegions(
  regionElements: ReadonlyMap<string, HTMLElement>,
  collapsed: ReadonlySet<string>,
  drawerMode: boolean,
  drawerOpen: boolean
): readonly string[] {
  /** Registered regions in canonical order. */
  const registered = orderRegisteredRegions(regionElements)
  /** Subset of registered regions that are currently visible and focusable. */
  const focusable: string[] = []
  for (const id of registered) {
    /** Registered DOM element for `id`. */
    const el = regionElements.get(id)
    if (el === undefined || !el.isConnected) continue
    if (id === LayoutRegionId.sidebar) {
      /** True when sidebar is hidden because it is collapsed or closed in drawer mode. */
      const sidebarHidden = !drawerOpen && (drawerMode || collapsed.has(id))
      if (sidebarHidden) continue
    } else if (collapsed.has(id)) {
      continue
    }
    focusable.push(id)
  }
  return focusable
}

/**
 * Resolves the index of the currently active region inside `focusable`, falling back to
 * `document.activeElement`.
 */
export function resolveActiveRegionIndex(
  focusable: readonly string[],
  focusedRegion: string | null,
  regionElements: ReadonlyMap<string, HTMLElement>
): number {
  if (focusedRegion !== null) {
    /** Direct index of `focusedRegion` inside `focusable`. */
    const direct = focusable.indexOf(focusedRegion)
    if (direct >= 0) return direct
  }
  if (typeof document !== 'undefined' && document.activeElement instanceof HTMLElement) {
    /** Currently focused DOM element inside the document. */
    const activeEl = document.activeElement
    for (let i = 0; i < focusable.length; i += 1) {
      /** Candidate registered region element. */
      const regionEl = regionElements.get(focusable[i])
      if (regionEl !== undefined && (regionEl === activeEl || regionEl.contains(activeEl))) return i
    }
  }
  return -1
}

/** Synchronizes `data-region-focused` attributes across all registered region elements. */
export function syncRegionFocusAttributes(
  regionElements: ReadonlyMap<string, HTMLElement>,
  focusedRegion: string | null
): void {
  for (const [id, el] of regionElements) {
    el.setAttribute('data-region-focused', id === focusedRegion ? 'true' : 'false')
  }
}

/** Builds a plain record copy of a `Map<string, number>` in O(n). */
export function mapToNumberRecord(
  map: ReadonlyMap<string, number>
): Readonly<Record<string, number>> {
  /** Snapshot record of numeric region sizes. */
  const out: Record<string, number> = {}
  for (const [key, value] of map) out[key] = value
  return out
}

/** Builds a plain boolean record of collapsed flags for canonical and collapsed regions in O(n). */
export function setToCollapsedRecord(
  collapsed: ReadonlySet<string>
): Readonly<Record<string, boolean>> {
  /** Snapshot record of collapsed booleans keyed by region id. */
  const out: Record<string, boolean> = {}
  /* Bounded by compile-time 5-element LAYOUT_REGION_ORDER constant. */
  for (const id of LAYOUT_REGION_ORDER) out[id] = collapsed.has(id)
  for (const id of collapsed) out[id] = true
  return out
}

/** Checks whether two string arrays have identical length and elements in order. */
export function sameStringList(a: readonly string[], b: readonly string[]): boolean {
  if (a.length !== b.length) return false
  for (let i = 0; i < a.length; i += 1) {
    if (a[i] !== b[i]) return false
  }
  return true
}
