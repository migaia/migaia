/**
 * Interactive overlay behavior runtime (`framework/browser/behavior.ts`, Browser R2/R3): Provides
 * `LayerStack` (z-index ordering), `FocusTrapController` (Tab/Shift+Tab trapping and trigger focus
 * restoration), and `BehaviorController` (Esc + outside dismiss + layer ordering).
 */
import { OutsideClickWatcher } from './gestures.ts'

/** Reason reported when a dismissible overlay layer closes. */
export type IBehaviorDismissReason = 'esc' | 'outside'

/** Configuration options for `BehaviorController`. */
export type IBehaviorControllerOptions = {
  readonly id: string
  readonly escDismiss?: boolean
  readonly outsideDismiss?: boolean
  readonly focusTrap?: boolean
  readonly returnFocus?: boolean
  readonly onDismiss?: (reason: IBehaviorDismissReason) => void
  readonly stack?: LayerStack
}

/** Selector matching keyboard-focusable elements inside a focus trap container. */
const FOCUSABLE_SELECTOR = [
  'a[href]',
  'button:not([disabled])',
  'input:not([disabled]):not([type="hidden"])',
  'select:not([disabled])',
  'textarea:not([disabled])',
  '[tabindex]:not([tabindex="-1"])'
].join(', ')

/** Returns visible keyboard-focusable descendants inside `container` in DOM order. */
function queryFocusable(container: HTMLElement): HTMLElement[] {
  /** Candidate matching elements inside `container`. */
  const nodes = container.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR)
  /** Filtered list of reachable focusable elements. */
  const out: HTMLElement[] = []
  for (const el of nodes) {
    if (el.hasAttribute('disabled') || el.getAttribute('aria-hidden') === 'true') continue
    if (typeof getComputedStyle === 'function') {
      const style = getComputedStyle(el)
      if (style.display === 'none' || style.visibility === 'hidden') continue
    }
    out.push(el)
  }
  return out
}

/** Manages deterministic z-index ordering for stacked overlays (`dialog`, `popover`, `menu`). */
export class LayerStack {
  /** Base z-index assigned to the first stacked layer. */
  readonly #baseZIndex: number
  /** Z-index increment per stacked layer. */
  readonly #step: number
  /** Ordered stack of active layer ids from bottom to top. */
  readonly #stack: string[] = []

  /** Creates a new layer stack starting at `baseZIndex` with `step` increments. */
  constructor(baseZIndex = 1000, step = 10) {
    this.#baseZIndex = baseZIndex
    this.#step = step
  }

  /** Pushes `id` to the top of the stack (moving it if already present) and returns its z-index. */
  push(id: string): number {
    this.remove(id)
    this.#stack.push(id)
    return this.#baseZIndex + (this.#stack.length - 1) * this.#step
  }

  /** Removes `id` from the stack if present. */
  remove(id: string): void {
    /** Index of `id` in `#stack`. */
    const idx = this.#stack.indexOf(id)
    if (idx >= 0) this.#stack.splice(idx, 1)
  }

  /** True when `id` is currently the topmost layer in the stack. */
  isTop(id: string): boolean {
    return this.#stack.length > 0 && this.#stack[this.#stack.length - 1] === id
  }

  /** Returns the current z-index of `id`, or `undefined` if not stacked. */
  zIndexOf(id: string): number | undefined {
    /** Index of `id` in `#stack`. */
    const idx = this.#stack.indexOf(id)
    return idx >= 0 ? this.#baseZIndex + idx * this.#step : undefined
  }

  /** Number of currently active stacked layers. */
  size(): number {
    return this.#stack.length
  }

  /** Clears all active layers from the stack. */
  reset(): void {
    this.#stack.length = 0
  }
}

/** Singleton default overlay layer stack shared across generated pages. */
export const layerStack = new LayerStack()

/**
 * Traps `Tab`/`Shift+Tab` keyboard focus inside a container and restores focus to the trigger on
 * close.
 */
export class FocusTrapController {
  /** Container DOM element whose descendants hold focus. */
  readonly #container: HTMLElement
  /** Whether Tab cycling is constrained inside `#container`. */
  readonly #trap: boolean
  /** Whether closing returns focus to the previously focused trigger element. */
  readonly #returnFocus: boolean
  /** Trigger element focused immediately before activation. */
  #previousFocus: HTMLElement | null = null
  /** True while the focus trap is active. */
  #active = false

  /** Creates a focus trap controller bound to `container`. */
  constructor(
    container: HTMLElement,
    options: { readonly trap: boolean; readonly returnFocus: boolean }
  ) {
    this.#container = container
    this.#trap = options.trap
    this.#returnFocus = options.returnFocus
  }

  /**
   * Captures the active element, attaches Tab trapping, and moves initial focus inside
   * `#container`.
   */
  activate(): void {
    if (this.#active || typeof document === 'undefined') return
    this.#active = true
    this.#previousFocus =
      document.activeElement instanceof HTMLElement ? document.activeElement : null
    if (this.#trap) {
      document.addEventListener('keydown', this.#onKeyDown, true)
      if (!this.#container.contains(document.activeElement)) {
        /** Focusable descendants available for initial focus. */
        const focusable = queryFocusable(this.#container)
        if (focusable.length > 0) focusable[0].focus()
      }
    }
  }

  /** Cycles Tab / Shift+Tab focus cleanly between the first and last focusable descendants. */
  #onKeyDown = (event: KeyboardEvent): void => {
    if (event.key !== 'Tab' || typeof document === 'undefined') return
    /** Current focusable elements inside `#container`. */
    const focusable = queryFocusable(this.#container)
    if (focusable.length === 0) {
      event.preventDefault()
      return
    }
    /** First and last focusable descendants. */
    const first = focusable[0]
    const last = focusable[focusable.length - 1]
    /** Currently focused element in the document. */
    const active = document.activeElement
    if (event.shiftKey) {
      if (active === first || !this.#container.contains(active)) {
        event.preventDefault()
        last.focus()
      }
    } else if (active === last || !this.#container.contains(active)) {
      event.preventDefault()
      first.focus()
    }
  }

  /** Releases Tab trapping and restores focus to `#previousFocus` when enabled. */
  deactivate(): void {
    if (!this.#active) return
    this.#active = false
    if (this.#trap && typeof document !== 'undefined') {
      document.removeEventListener('keydown', this.#onKeyDown, true)
    }
    if (this.#returnFocus && this.#previousFocus !== null && this.#previousFocus.isConnected) {
      this.#previousFocus.focus()
    }
    this.#previousFocus = null
  }
}

/**
 * Coordinates `LayerStack` z-index, `FocusTrapController`, Escape key dismiss, and outside-click
 * dismiss.
 */
export class BehaviorController {
  /** Root container element observed by this behavior instance. */
  readonly #element: HTMLElement
  /** Concrete element receiving CSS `zIndex` (first child when wrapper uses `display: contents`). */
  readonly #styleTarget: HTMLElement
  /** Layer identifier registered in `#stack`. */
  readonly #id: string
  /** Owning layer stack instance. */
  readonly #stack: LayerStack
  /** Assigned layer z-index while active. */
  readonly #zIndex: number
  /** Previous inline z-index saved before activation for clean restoration. */
  readonly #prevZIndex: string
  /** Whether Escape key triggers `onDismiss('esc')`. */
  readonly #escDismiss: boolean
  /** Optional dismiss callback invoked on Esc or outside pointerdown. */
  readonly #onDismiss: ((reason: IBehaviorDismissReason) => void) | undefined
  /** Optional active focus trap controller. */
  readonly #focusTrap: FocusTrapController | undefined
  /** Optional outside pointerdown watcher. */
  readonly #outsideWatcher: OutsideClickWatcher | undefined
  /** True after `dispose()` has cleaned up resources. */
  #disposed = false

  /** Activates layer ordering, focus trapping/return, and dismiss listeners on `element`. */
  constructor(element: HTMLElement, options: IBehaviorControllerOptions) {
    this.#element = element
    this.#styleTarget =
      element.style.display === 'contents' && element.firstElementChild instanceof HTMLElement
        ? element.firstElementChild
        : element
    this.#id = options.id
    this.#stack = options.stack ?? layerStack
    this.#escDismiss = options.escDismiss === true
    this.#onDismiss = options.onDismiss
    this.#zIndex = this.#stack.push(this.#id)
    this.#prevZIndex = this.#styleTarget.style.zIndex
    this.#styleTarget.style.zIndex = String(this.#zIndex)
    this.#element.dataset.layerZ = String(this.#zIndex)
    this.#styleTarget.dataset.layerZ = String(this.#zIndex)

    if (options.focusTrap === true || options.returnFocus === true) {
      this.#focusTrap = new FocusTrapController(element, {
        trap: options.focusTrap === true,
        returnFocus: options.returnFocus === true
      })
      this.#focusTrap.activate()
    }
    if (this.#escDismiss && typeof document !== 'undefined') {
      document.addEventListener('keydown', this.#onKeyDown)
    }
    if (options.outsideDismiss === true) {
      this.#outsideWatcher = new OutsideClickWatcher(element, this.#onOutside)
    }
  }

  /** Assigned z-index from `LayerStack`. */
  get zIndex(): number {
    return this.#zIndex
  }

  /** Handles Escape key dismiss when this layer is topmost. */
  #onKeyDown = (event: KeyboardEvent): void => {
    if (event.key !== 'Escape' || !this.#stack.isTop(this.#id)) return
    event.preventDefault()
    this.#onDismiss?.('esc')
  }

  /** Handles outside pointerdown dismiss when this layer is topmost. */
  #onOutside = (): void => {
    if (!this.#stack.isTop(this.#id)) return
    this.#onDismiss?.('outside')
  }

  /** Detaches dismiss listeners, deactivates focus trap (restoring focus), and pops layer stack. */
  dispose = (): void => {
    if (this.#disposed) return
    this.#disposed = true
    this.#outsideWatcher?.dispose()
    if (this.#escDismiss && typeof document !== 'undefined') {
      document.removeEventListener('keydown', this.#onKeyDown)
    }
    this.#focusTrap?.deactivate()
    this.#stack.remove(this.#id)
    this.#styleTarget.style.zIndex = this.#prevZIndex
    delete this.#element.dataset.layerZ
    delete this.#styleTarget.dataset.layerZ
  }
}
