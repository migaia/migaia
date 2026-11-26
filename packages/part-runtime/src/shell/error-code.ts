/**
 * Shell runtime error codes (`part.shell`). Preserves native Error identity and original `cause`
 * across runtime error reporting.
 */
import { reportError, type ICodedError } from '../error-code.ts'

/** Registered error-domain name for the shell runtime and shell plugin. */
export const ERROR_SOURCE = 'part.shell' as const

/** Alias for `ERROR_SOURCE` kept for callers referencing the shell error domain explicitly. */
export const SHELL_ERROR_SOURCE = ERROR_SOURCE

/** Semantic error codes emitted by `framework/shell` and `plugins/shell`. */
export const ShellErrorCode = {
  /** Loading a lazy i18n message catalog failed. */
  I18N_LAZY_LOAD_FAILED: 'I18N_LAZY_LOAD_FAILED',
  /** Persisting or reading the active locale in Web Storage failed. */
  I18N_LOCALE_STORAGE_FAILED: 'I18N_LOCALE_STORAGE_FAILED',
  /** Formatting a value with `Intl` failed (e.g. invalid currency or locale tag). */
  I18N_FORMAT_FAILED: 'I18N_FORMAT_FAILED',
  /** A resettable React error boundary caught a child render failure. */
  BOUNDARY_CAUGHT: 'BOUNDARY_CAUGHT',
  /** One or more error events were dropped after exceeding the per-second dispatch rate limit. */
  ERROR_EVENTS_DROPPED: 'ERROR_EVENTS_DROPPED'
} as const

/** Union of all shell error code strings. */
export type ShellErrorCode = keyof typeof ShellErrorCode

/**
 * Constructs a native Error tagged with `SHELL_ERROR_SOURCE` and `code`, preserving any original
 * failure on `cause`.
 */
export function createShellError(
  code: ShellErrorCode,
  message: string,
  cause?: unknown
): ICodedError {
  /** Native Error instance preserving optional cause chain. */
  const base = cause === undefined ? new Error(message) : new Error(message, { cause })
  return Object.assign(base, { source: SHELL_ERROR_SOURCE, code: ShellErrorCode[code] })
}

/** Constructs and reports a coded shell error through the core runtime error channel. */
export function reportShellError(
  code: ShellErrorCode,
  message: string,
  cause?: unknown
): ICodedError {
  /** Coded shell error instance to report and return. */
  const coded = createShellError(code, message, cause)
  reportError(coded)
  return coded
}
