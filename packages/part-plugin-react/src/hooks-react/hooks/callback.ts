/**
 * React `useCallback` built-in hook unit (`plugins/hooks-react/hooks/callback.ts`, HK41–HK69).
 * Memoizes an invocable callback across renders while enforcing value-reference-only `deps`.
 */
import { useCallback, useRef } from 'react'
import { defineHook } from '@migaia/part-host'
import { assertValueRefDeps } from '../validate.ts'

/** Arguments accepted by `useReactCallback`. */
export type IReactCallbackArgs<
  TArgs extends readonly unknown[] = readonly unknown[],
  TResult = unknown
> = {
  /** Target handler invoked by `{ invoke }`. */
  readonly fn?: (...callArgs: TArgs) => TResult
  /** Value-reference-only dependency list (functions and symbols are rejected). */
  readonly deps?: readonly unknown[]
  /** When `false`, `invoke` returns `undefined` without calling `fn` (default `true`). */
  readonly enabled?: boolean
}

/** Result returned by `useReactCallback`. */
export type IReactCallbackResult<
  TArgs extends readonly unknown[] = readonly unknown[],
  TResult = unknown
> = {
  /** Memoized callback function callable from props or event chains. */
  readonly invoke: (...callArgs: TArgs) => TResult | undefined
}

/** Invokes `fn` with `callArgs` only when `enabled` is true and `fn` is callable. */
function runCallback<TArgs extends readonly unknown[], TResult>(
  enabled: boolean,
  fn: ((...callArgs: TArgs) => TResult) | undefined,
  callArgs: TArgs
): TResult | undefined {
  if (!enabled || typeof fn !== 'function') return undefined
  return fn(...callArgs)
}

/** Wraps React `useCallback(..., deps)` with value-reference-only `deps` enforcement. */
export function useReactCallback<
  TArgs extends readonly unknown[] = readonly unknown[],
  TResult = unknown
>(args?: IReactCallbackArgs<TArgs, TResult>): IReactCallbackResult<TArgs, TResult> {
  /** Validated value-reference dependency list. */
  const deps = assertValueRefDeps('useReactCallback', args?.deps)
  /** Latest handler function kept in a ref so `deps` stay value references only. */
  const fnRef = useRef(args?.fn)
  fnRef.current = args?.fn
  /** Latest enabled flag kept in a ref. */
  const enabledRef = useRef(args?.enabled !== false)
  enabledRef.current = args?.enabled !== false

  /** Memoized invoker refreshed only when value-reference `deps` change. */
  const invoke = useCallback(
    (...callArgs: TArgs): TResult | undefined =>
      runCallback(enabledRef.current, fnRef.current, callArgs),
    deps
  )

  return { invoke }
}

export default defineHook({
  use: 'useReactCallback',
  args: {
    deps: 'array',
    enabled: 'boolean'
  },
  result: {
    invoke: 'any'
  }
})
