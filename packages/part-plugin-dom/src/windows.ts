/**
 * Browser window handle registry and navigation helpers (`windows.ts`): Supports synchronous
 * user-activated `open`, `navigate` via `location.replace`, and idempotent `close` with opaque
 * string handles scoped to one registry instance.
 */
import { createDomError, DomErrorCode } from './error-code.ts'
import { domErrorText } from './text.ts'

/** Window feature options serialized into the 3rd argument of `window.open`. */
export type IWindowFeatures = {
  readonly popup?: boolean
  readonly width?: number
  readonly height?: number
  readonly left?: number
  readonly top?: number
  readonly noopener?: boolean
  readonly noreferrer?: boolean
}

/** Options accepted by `WindowRegistry.open`. */
export type IWindowOpenOptions = {
  readonly to?: string
  readonly href?: string
  readonly target?: string
  readonly window?: IWindowFeatures
  /** When true, requires active browser user activation before calling `window.open`. */
  readonly requireUserActivation?: boolean
  /** Explicit activation override for testing or queued/deferred execution guards. */
  readonly userActivation?: boolean
}

/** Result returned by `WindowRegistry.open`. */
export type IWindowOpenResult = {
  readonly window: string
}

/** Options accepted by `WindowRegistry.navigate`. */
export type IWindowNavigateOptions = {
  readonly window: string
  readonly to?: string
  readonly href?: string
}

/** Options accepted by `WindowRegistry.close`. */
export type IWindowCloseOptions = {
  readonly window: string
}

/** Returns true when the browser reports an active transient user activation gesture. */
export function hasUserActivation(): boolean {
  if (typeof navigator === 'undefined') return false
  /** Optional User Activation API exposed by Chromium/modern browsers. */
  const activation = (
    navigator as Navigator & { readonly userActivation?: { readonly isActive?: boolean } }
  ).userActivation
  if (activation === undefined) return true
  return activation.isActive === true
}

/**
 * Validates and resolves an internal `to` path or external `href` URL, throwing
 * `WINDOW_TARGET_INVALID` on malformed or non-http(s) targets.
 */
function resolveWindowTarget(to: string | undefined, href: string | undefined): string {
  if (to === undefined && href === undefined) return 'about:blank'
  if (to !== undefined) {
    if (!to.startsWith('/') || to.startsWith('//')) {
      throw createDomError(DomErrorCode.WINDOW_TARGET_INVALID, domErrorText.windowTargetInvalid(to))
    }
    return to
  }
  /** Candidate external URL string. */
  const raw = href ?? ''
  /** Parsed URL verifying allowed http/https protocol. */
  let parsed: URL
  try {
    parsed = new URL(raw)
  } catch (error) {
    throw createDomError(
      DomErrorCode.WINDOW_TARGET_INVALID,
      domErrorText.windowTargetInvalid(raw),
      error
    )
  }
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    throw createDomError(DomErrorCode.WINDOW_TARGET_INVALID, domErrorText.windowTargetInvalid(raw))
  }
  return parsed.href
}

/** Serializes window open feature flags, omitting `noopener` when the window handle stays tracked. */
function serializeWindowFeatures(
  features: IWindowFeatures | undefined,
  keepHandle: boolean
): string {
  if (features === undefined) return ''
  /** Ordered `key=value` feature tokens. */
  const parts: string[] = []
  if (features.popup === true) parts.push('popup=yes')
  if (features.width !== undefined) parts.push(`width=${Math.round(features.width)}`)
  if (features.height !== undefined) parts.push(`height=${Math.round(features.height)}`)
  if (features.left !== undefined) parts.push(`left=${Math.round(features.left)}`)
  if (features.top !== undefined) parts.push(`top=${Math.round(features.top)}`)
  if (!keepHandle && features.noopener === true) parts.push('noopener')
  if (!keepHandle && features.noreferrer === true) parts.push('noreferrer')
  return parts.join(',')
}

/** O(1) registry mapping opaque string handles to opened browser `Window` references. */
export class WindowRegistry {
  /** Active open window references keyed by opaque handle id. */
  readonly #handles = new Map<string, Window>()
  /** Monotonic counter ensuring deterministic unique handle identifiers. */
  #seq = 0

  /**
   * Opens a browser window synchronously, stores it under an opaque handle, and clears `opener`
   * when `noopener` applies so the handle remains navigable.
   */
  open(options: IWindowOpenOptions = {}): IWindowOpenResult {
    /** Whether active user activation is satisfied for this call. */
    const activated =
      options.userActivation !== undefined
        ? options.userActivation
        : options.requireUserActivation === true
          ? hasUserActivation()
          : true
    if (!activated) {
      throw createDomError(
        DomErrorCode.WINDOW_BLOCKED,
        domErrorText.windowBlocked('activation'),
        undefined,
        { reason: 'activation' }
      )
    }

    /** Validated initial URL (`about:blank` when both `to` and `href` are omitted). */
    const url = resolveWindowTarget(options.to, options.href)
    /** Target browsing context name (defaults to `'_blank'`). */
    const target = options.target ?? '_blank'
    /** Whether `opener` should be cleared after open (defaults to true for `_blank`). */
    const wantNoopener = options.window?.noopener ?? target === '_blank'
    /** Serialized feature string keeping the returned Window handle accessible. */
    const featureStr = serializeWindowFeatures(options.window, true)

    if (typeof window === 'undefined' || typeof window.open !== 'function') {
      throw createDomError(
        DomErrorCode.WINDOW_BLOCKED,
        domErrorText.windowBlocked('unavailable'),
        undefined,
        { reason: 'unavailable' }
      )
    }

    /** Browser Window returned by `window.open`, or `null` if blocked by popup blocker. */
    const opened = window.open(url, target, featureStr)
    if (opened === null) {
      throw createDomError(
        DomErrorCode.WINDOW_BLOCKED,
        domErrorText.windowBlocked('popup'),
        undefined,
        { reason: 'popup' }
      )
    }
    if (wantNoopener) {
      try {
        opened.opener = null
      } catch {
        /* ignore cross-origin or readonly opener environments */
      }
    }

    this.#seq += 1
    /** Opaque string handle returned to metadata steps. */
    const handle = `win-${this.#seq}`
    this.#handles.set(handle, opened)
    return { window: handle }
  }

  /** Navigates a tracked window via `location.replace`, rejecting unknown or closed handles. */
  navigate(options: IWindowNavigateOptions): void {
    /** Validated navigation destination URL. */
    const url = resolveWindowTarget(options.to, options.href)
    /** Tracked window reference for `options.window`. */
    const win = this.#handles.get(options.window)
    if (win === undefined) {
      throw createDomError(DomErrorCode.WINDOW_UNKNOWN, domErrorText.windowUnknown(options.window))
    }
    if (win.closed) {
      this.#handles.delete(options.window)
      throw createDomError(DomErrorCode.WINDOW_CLOSED, domErrorText.windowClosed(options.window))
    }
    win.location.replace(url)
  }

  /** Closes a tracked window and removes its handle; idempotent for missing or closed handles. */
  close(options: IWindowCloseOptions): void {
    /** Tracked window reference for `options.window`. */
    const win = this.#handles.get(options.window)
    if (win === undefined) return
    this.#handles.delete(options.window)
    if (!win.closed && typeof win.close === 'function') {
      win.close()
    }
  }

  /** Returns true when `handle` is currently tracked in the registry. */
  has(handle: string): boolean {
    return this.#handles.has(handle)
  }

  /** Number of currently tracked window handles. */
  size(): number {
    return this.#handles.size
  }

  /** Clears all tracked handles without closing the underlying windows. */
  clear(): void {
    this.#handles.clear()
  }
}

/** Singleton browser window registry backing window open/navigate/close helpers. */
export const windowFeature = new WindowRegistry()

/** Opens a tracked window on the default `windowFeature` registry. */
export function openWindow(options?: IWindowOpenOptions): IWindowOpenResult {
  return windowFeature.open(options)
}

/** Navigates a tracked window on the default `windowFeature` registry. */
export function navigateWindow(options: IWindowNavigateOptions): void {
  windowFeature.navigate(options)
}

/** Closes a tracked window on the default `windowFeature` registry. */
export function closeWindow(options: IWindowCloseOptions): void {
  windowFeature.close(options)
}
