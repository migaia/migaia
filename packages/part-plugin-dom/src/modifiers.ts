/**
 * Browser event modifiers (`framework/browser/`): `debounce`, `throttle`, `once`, `prevent`,
 * `stop`, `selfOnly`, and `keyFilter`.
 */

/** Event handler signature wrapped by browser modifiers. */
export type IHandler = (detail?: unknown) => void

/** Stateful debounce wrapper avoiding nested callbacks. */
class DebouncedHandler {
  /** Wrapped handler invoked after the quiet window. */
  readonly #handler: IHandler
  /** Delay window in milliseconds. */
  readonly #ms: number
  /** Active timeout handle, if scheduled. */
  #timer: ReturnType<typeof setTimeout> | undefined
  /** Most recent event detail stored until timer expiry. */
  #lastDetail: unknown

  /** Creates a debounced handler wrapper. */
  constructor(handler: IHandler, ms: number) {
    this.#handler = handler
    this.#ms = ms
  }

  /** Timer callback invoking the wrapped handler with the latest detail. */
  #fire = (): void => {
    this.#timer = undefined
    this.#handler(this.#lastDetail)
  }

  /** Schedules or resets the debounce timer with the latest event detail. */
  invoke = (detail?: unknown): void => {
    if (this.#timer !== undefined) clearTimeout(this.#timer)
    this.#lastDetail = detail
    this.#timer = setTimeout(this.#fire, this.#ms)
  }
}

/** Debounce: runs `handler` after `ms` milliseconds without a new call. */
export function debounce(handler: IHandler, ms: number): IHandler {
  return new DebouncedHandler(handler, ms).invoke
}

/** Throttle: runs `handler` at most once per `ms` milliseconds. */
export function throttle(handler: IHandler, ms: number): IHandler {
  /** Timestamp (ms) of the last accepted invocation. */
  let last = 0
  return (detail) => {
    /** Current wall-clock timestamp in ms. */
    const now = Date.now()
    if (now - last < ms) return
    last = now
    handler(detail)
  }
}

/** Once: runs `handler` only on the first invocation. */
export function once(handler: IHandler): IHandler {
  /** Tracks whether `handler` has already fired. */
  let done = false
  return (detail) => {
    if (done) return
    done = true
    handler(detail)
  }
}

/** Calls `preventDefault()` on a DOM or synthetic event before forwarding. */
export function prevent(handler: IHandler): IHandler {
  return (detail) => {
    if (detail && typeof (detail as Event).preventDefault === 'function')
      (detail as Event).preventDefault()
    handler(detail)
  }
}

/** Calls `stopPropagation()` on a DOM or synthetic event before forwarding. */
export function stop(handler: IHandler): IHandler {
  return (detail) => {
    if (detail && typeof (detail as Event).stopPropagation === 'function')
      (detail as Event).stopPropagation()
    handler(detail)
  }
}

/** Runs `handler` only when the event `target` equals `currentTarget`. */
export function selfOnly(handler: IHandler): IHandler {
  return (detail) => {
    /** Candidate DOM/synthetic event object. */
    const event = detail as
      | { readonly target?: unknown; readonly currentTarget?: unknown }
      | undefined
    if (event && event.target !== event.currentTarget) return
    handler(detail)
  }
}

/** Runs `handler` only when a keyboard event matches `key`. */
export function keyFilter(handler: IHandler, key: string): IHandler {
  return (detail) => {
    /** Candidate keyboard event object. */
    const event = detail as { readonly key?: string } | undefined
    if (event?.key !== key) return
    handler(detail)
  }
}

/**
 * Runs `handler` only when a mouse/pointer event was triggered by the middle button (`button ===
 * 1`).
 */
export function middleOnly(handler: IHandler): IHandler {
  return (detail) => {
    /** Candidate mouse/pointer event object. */
    const event = detail as { readonly button?: number } | undefined
    if (event?.button !== 1) return
    handler(detail)
  }
}
