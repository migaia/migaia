/**
 * React `useMemo` built-in hook unit (`plugins/hooks-react/hooks/memo.ts`, HK41–HK69). Memoizes a
 * derived value across renders while enforcing value-reference-only `deps`.
 */
import { useMemo, useRef } from 'react'
import { defineHook } from '@migaia/part-host'
import { assertValueRefDeps } from '../validate.ts'

/** Arguments accepted by `useReactMemo`. */
export type IReactMemoArgs<T = unknown> = {
  /** Pure compute function receiving the validated value-reference `deps` array. */
  readonly compute?: (deps: readonly unknown[]) => T
  /** Value-reference-only dependency list (functions and symbols are rejected). */
  readonly deps?: readonly unknown[]
  /** Fallback value returned when `compute` is omitted. */
  readonly value?: T
  /** When `false`, skips recomputation and returns `args.value` (default `true`). */
  readonly enabled?: boolean
}

/** Result returned by `useReactMemo`. */
export type IReactMemoResult<T = unknown> = {
  /** Memoized computed value. */
  readonly value: T
}

/** Evaluates `compute(deps)` when provided, otherwise returns `fallback` or the single dep. */
function evaluateMemo<T>(
  compute: ((deps: readonly unknown[]) => T) | undefined,
  deps: readonly unknown[],
  fallback: T | undefined
): T {
  if (typeof compute === 'function') return compute(deps)
  if (fallback !== undefined) return fallback
  return (deps.length === 1 ? deps[0] : deps) as T
}

/** Wraps React `useMemo(() => compute(deps), deps)` with value-reference-only `deps` enforcement. */
export function useReactMemo<T = unknown>(args?: IReactMemoArgs<T>): IReactMemoResult<T> {
  /** Validated value-reference dependency list. */
  const deps = assertValueRefDeps('useReactMemo', args?.deps)
  /** Latest compute function kept in a ref so only value-ref `deps` drive memoization. */
  const computeRef = useRef(args?.compute)
  computeRef.current = args?.compute
  /** Latest fallback value kept in a ref. */
  const fallbackRef = useRef(args?.value)
  fallbackRef.current = args?.value

  /** Memoized result recomputed only when `deps` change. */
  const memoized = useMemo(() => evaluateMemo(computeRef.current, deps, fallbackRef.current), deps)
  /** Effective value respecting `args.enabled !== false`. */
  const value = args?.enabled === false ? (args.value as T) : memoized
  return { value }
}

export default defineHook({
  use: 'useReactMemo',
  args: {
    deps: 'array',
    value: 'any',
    enabled: 'boolean'
  },
  result: {
    value: 'any'
  }
})
