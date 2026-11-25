/**
 * Shared validation and coded error helpers for `plugins/hooks-react/`. Enforces the 19:30
 * HK41–HK69 contract that `deps` arrays contain value references only.
 */
import {
  createReactHookError,
  ERROR_SOURCE,
  REACT_HOOK_ERROR_SOURCE,
  ReactHookErrorCode
} from './error-code.ts'

export { createReactHookError, ERROR_SOURCE, REACT_HOOK_ERROR_SOURCE, ReactHookErrorCode }

/**
 * Validates that `deps` is either omitted or an array of value references only (no functions or
 * symbols, per HK41–HK69). Returns a normalized readonly array.
 */
export function assertValueRefDeps(hookName: string, deps: unknown): readonly unknown[] {
  if (deps === undefined) return []
  if (!Array.isArray(deps)) {
    throw createReactHookError(
      ReactHookErrorCode.INVALID_DEPS_ARRAY,
      `${hookName}: deps must be an array of value references`
    )
  }
  for (let i = 0; i < deps.length; i += 1) {
    /** Single dependency entry checked for value-reference compliance. */
    const item = deps[i]
    if (typeof item === 'function' || typeof item === 'symbol') {
      throw createReactHookError(
        ReactHookErrorCode.NON_VALUE_DEP,
        `${hookName}: deps[${i}] must be a value reference, got ${typeof item}`
      )
    }
  }
  return deps
}
