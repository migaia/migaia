/**
 * Browser plugin error codes (`part.dom`): window handle/activation, clipboard, native error
 * capture, derived ARIA overrides, style hook types, and layout region placement.
 */
import type { ICodedError } from '@migaia/part-runtime'

/** Registered error-domain name for the browser DOM plugin. */
export const ERROR_SOURCE = 'part.dom' as const

/** Alias for `ERROR_SOURCE` kept for callers referencing the DOM error domain explicitly. */
export const DOM_ERROR_SOURCE = ERROR_SOURCE

/** Semantic error codes emitted by browser runtime helpers and DOM generation-time validators. */
export const DomErrorCode = {
  /** Captured browser native error was not an Error object or came from a cross-origin script. */
  NATIVE_ERROR: 'NATIVE_ERROR',
  /** Browser blocked opening a window or the call ran without active user activation. */
  WINDOW_BLOCKED: 'WINDOW_BLOCKED',
  /** Referenced window handle does not exist in the active window registry. */
  WINDOW_UNKNOWN: 'WINDOW_UNKNOWN',
  /** Target window handle was already closed before navigation. */
  WINDOW_CLOSED: 'WINDOW_CLOSED',
  /** Window navigation target is neither a valid internal path nor an http/https URL. */
  WINDOW_TARGET_INVALID: 'WINDOW_TARGET_INVALID',
  /** Writing text to the browser clipboard failed or was denied permission. */
  CLIPBOARD_WRITE_FAILED: 'CLIPBOARD_WRITE_FAILED',
  /** Explicit node ARIA attribute attempted to override a behavior-derived ARIA attribute. */
  ARIA_DERIVED_OVERRIDE: 'ARIA_DERIVED_OVERRIDE',
  /** Node style hook value does not match the part's declared style hook type. */
  STYLE_HOOK_TYPE_INVALID: 'STYLE_HOOK_TYPE_INVALID',
  /** Layout region node was placed in an incompatible, unknown, or duplicate layout slot. */
  LAYOUT_REGION_SLOT_INVALID: 'LAYOUT_REGION_SLOT_INVALID'
} as const

/** Union of all browser DOM plugin error code strings. */
export type DomErrorCode = keyof typeof DomErrorCode

/** Structured DOM error carrying `source`, `code`, and optional `detail` / `reason` metadata. */
export type IDomCodedError = ICodedError & {
  readonly reason?: string
  readonly detail?: Readonly<Record<string, unknown>>
}

/**
 * Constructs a native Error tagged with `DOM_ERROR_SOURCE` and `code`, preserving optional `cause`
 * and structured `detail` fields.
 */
export function createDomError(
  code: DomErrorCode,
  message: string,
  cause?: unknown,
  detail?: Readonly<Record<string, unknown>>
): IDomCodedError {
  /** Native Error instance retaining optional underlying cause. */
  const error = cause === undefined ? new Error(message) : new Error(message, { cause })
  /** Optional top-level reason string mirrored from `detail.reason` when present. */
  const reason = typeof detail?.reason === 'string' ? detail.reason : undefined
  return Object.assign(error, {
    source: DOM_ERROR_SOURCE,
    code,
    ...(reason !== undefined ? { reason } : {}),
    ...(detail !== undefined ? { detail } : {})
  })
}
