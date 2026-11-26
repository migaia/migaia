/**
 * Browser platform APIs (`platform-apis.ts`): Clipboard read/write with coded permission-failure
 * propagation, window scroll, and target `scrollIntoView` with dev missing-target warning.
 */
import { createDomError, DomErrorCode } from './error-code.ts'
import { domErrorText } from './text.ts'

/** Options accepted by `scrollWindow` and `{ scrollTo }` event steps. */
export type IScrollWindowOptions = {
  readonly top?: number
  readonly left?: number
  readonly behavior?: 'auto' | 'smooth'
}

/** Options accepted by `scrollIntoView` and `{ scroll: 'into-view' }` event steps. */
export type IScrollIntoViewOptions = {
  readonly behavior?: ScrollBehavior
  readonly block?: ScrollLogicalPosition
  readonly inline?: ScrollLogicalPosition
  /** When true, logs a dev warning if the target element cannot be found (defaults to true). */
  readonly warnMissing?: boolean
}

/** In-memory clipboard cache updated on successful writes for fallback reads. */
let clipboardMemoryFallback = ''

/** Optional callback invoked after scrolling to refresh reactive environment scroll coordinates. */
let scrollRefreshHook: (() => void) | undefined

/** Registers the environment scroll-coordinate refresh callback called after programmatic scrolls. */
export function registerScrollRefreshHook(refresh: () => void): void {
  scrollRefreshHook = refresh
}

/**
 * Writes `text` to the browser clipboard. Throws a coded `CLIPBOARD_WRITE_FAILED` error when
 * clipboard access is unavailable or permission is denied so event chains forward the failure to
 * the error outlet without undoing prior steps.
 */
export async function copyClipboard(text: string): Promise<boolean> {
  if (typeof navigator === 'undefined' || typeof navigator.clipboard?.writeText !== 'function') {
    throw createDomError(
      DomErrorCode.CLIPBOARD_WRITE_FAILED,
      domErrorText.clipboardWriteFailed('Clipboard API is unavailable')
    )
  }
  try {
    await navigator.clipboard.writeText(text)
    clipboardMemoryFallback = text
    return true
  } catch (error) {
    /** Human-readable reason extracted from the native clipboard rejection. */
    const reason = error instanceof Error ? error.message : String(error)
    throw createDomError(
      DomErrorCode.CLIPBOARD_WRITE_FAILED,
      domErrorText.clipboardWriteFailed(reason),
      error
    )
  }
}

/**
 * Reads text from the system clipboard, falling back to the in-memory clipboard buffer when
 * blocked.
 */
export async function readClipboard(): Promise<string> {
  if (typeof navigator !== 'undefined' && typeof navigator.clipboard?.readText === 'function') {
    try {
      /** Text retrieved from native Clipboard API. */
      const value = await navigator.clipboard.readText()
      if (value.length > 0 || clipboardMemoryFallback.length === 0) return value
    } catch {
      return clipboardMemoryFallback
    }
  }
  return clipboardMemoryFallback
}

/** Scrolls `window` to `{ top, left, behavior }` and refreshes reactive scroll coordinates. */
export function scrollWindow(opts: IScrollWindowOptions): void {
  if (typeof window === 'undefined' || typeof window.scrollTo !== 'function') return
  window.scrollTo({
    top: opts.top,
    left: opts.left,
    behavior: opts.behavior ?? 'auto'
  })
  scrollRefreshHook?.()
}

/** Resolves an element reference, DOM id, `data-node` id, or CSS selector to an `Element`. */
function resolveScrollTarget(target: Element | string | null | undefined): Element | null {
  if (target === null || target === undefined) return null
  if (typeof target !== 'string') return target
  if (typeof document === 'undefined' || target.length === 0) return null
  /** Direct DOM id lookup. */
  const byId = document.getElementById(target)
  if (byId !== null) return byId
  /** Generated node marker attribute lookup. */
  const byNode = document.querySelector(`[data-node="${CSS.escape(target)}"]`)
  if (byNode !== null) return byNode
  try {
    return document.querySelector(target)
  } catch {
    return null
  }
}

/**
 * Scrolls `target` into view and refreshes environment scroll coordinates. When the target element
 * cannot be found, performs no scroll and emits a dev warning.
 */
export function scrollIntoView(
  target: Element | string | null | undefined,
  opts: IScrollIntoViewOptions = {}
): boolean {
  /** Concrete DOM element resolved from `target`. */
  const el = resolveScrollTarget(target)
  if (el === null) {
    if (opts.warnMissing !== false) {
      console.warn(
        `scrollIntoView: target "${typeof target === 'string' ? target : 'element'}" was not found`
      )
    }
    return false
  }
  if (typeof el.scrollIntoView === 'function') {
    el.scrollIntoView({
      behavior: opts.behavior ?? 'auto',
      block: opts.block ?? 'nearest',
      inline: opts.inline ?? 'nearest'
    })
  }
  scrollRefreshHook?.()
  return true
}
