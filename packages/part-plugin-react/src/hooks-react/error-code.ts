/** React built-in hook error codes (`part.hooks.react`). */
import type { ICodedError } from '@migaia/part-runtime'

/** Registered error-domain name for React built-in hook units. */
export const ERROR_SOURCE = 'part.hooks.react' as const

/** Alias for `ERROR_SOURCE` kept for explicit React hook domain references. */
export const REACT_HOOK_ERROR_SOURCE = ERROR_SOURCE

/** Semantic error codes thrown by React built-in hook units. */
export const ReactHookErrorCode = {
  /** `deps` argument was provided as a non-array value. */
  INVALID_DEPS_ARRAY: 'INVALID_DEPS_ARRAY',
  /** An entry inside `deps` was a function or symbol rather than a value reference. */
  NON_VALUE_DEP: 'NON_VALUE_DEP'
} as const

/** Union of all React built-in hook error codes. */
export type ReactHookErrorCode = keyof typeof ReactHookErrorCode

/** Constructs a native coded Error for React built-in hook units, preserving any `cause`. */
export function createReactHookError(
  code: ReactHookErrorCode,
  message: string,
  cause?: unknown
): ICodedError {
  /** Native Error carrying optional cause chain. */
  const error = cause === undefined ? new Error(message) : new Error(message, { cause })
  return Object.assign(error, { source: ERROR_SOURCE, code })
}
