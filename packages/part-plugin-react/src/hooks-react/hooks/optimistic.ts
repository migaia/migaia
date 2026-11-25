/**
 * React `useOptimistic` built-in hook unit (`plugins/hooks-react/hooks/optimistic.ts`, HK41–HK69).
 * Exposes optimistic UI state and an `add` action while an async transition is in flight.
 */
import { useCallback, useOptimistic, useRef } from 'react'
import { defineHook } from '@migaia/part-host'

/** Built-in reduction modes when no custom `reducer` function is supplied. */
export const OptimisticMode = {
  /** Replaces the current state with the optimistic value. */
  replace: 'replace',
  /** Appends the optimistic item when the current state is an array. */
  append: 'append'
} as const

/** Union of built-in optimistic reduction modes. */
export type OptimisticMode = keyof typeof OptimisticMode

/** Arguments accepted by `useReactOptimistic`. */
export type IReactOptimisticArgs<T = unknown, A = T> = {
  /** Authoritative base value returned when no optimistic transition is pending. */
  readonly value?: T
  /** Optional custom reducer combining base state with an optimistic update. */
  readonly reducer?: (current: T, optimisticValue: A) => T
  /** Built-in reduction strategy when `reducer` is omitted (`'replace'` or `'append'`). */
  readonly mode?: OptimisticMode
  /** When `false`, `add` is a no-op (default `true`). */
  readonly enabled?: boolean
}

/** Result returned by `useReactOptimistic`. */
export type IReactOptimisticResult<T = unknown, A = T> = {
  /** Current optimistic or committed value. */
  readonly value: T
  /** Applies an optimistic update for the active transition. */
  readonly add: (optimisticValue: A) => void
}

/** Default optimistic reducer honoring `mode: 'append'` for arrays and `'replace'` otherwise. */
function applyDefaultOptimistic<T, A>(mode: OptimisticMode, current: T, optimisticValue: A): T {
  if (mode === OptimisticMode.append && Array.isArray(current)) {
    return [...current, optimisticValue] as unknown as T
  }
  return optimisticValue as unknown as T
}

/** Wraps React 19 `useOptimistic(args.value, reducer)` and returns `{ value, add }`. */
export function useReactOptimistic<T = unknown, A = T>(
  args?: IReactOptimisticArgs<T, A>
): IReactOptimisticResult<T, A> {
  /** Active enabled flag kept in a ref for stable `add` identity. */
  const enabledRef = useRef(args?.enabled !== false)
  enabledRef.current = args?.enabled !== false
  /** Active custom reducer kept in a ref so hook invocations remain predictable. */
  const reducerRef = useRef(args?.reducer)
  reducerRef.current = args?.reducer
  /** Active built-in reduction mode when no custom reducer is provided. */
  const modeRef = useRef<OptimisticMode>(args?.mode ?? OptimisticMode.replace)
  modeRef.current = args?.mode ?? OptimisticMode.replace

  /** Optimistic value and React setter pair. */
  const [value, addOptimistic] = useOptimistic<T, A>(args?.value as T, (current, next) =>
    reducerRef.current !== undefined
      ? reducerRef.current(current, next)
      : applyDefaultOptimistic(modeRef.current, current, next)
  )

  /** Stable action applying an optimistic update when enabled. */
  const add = useCallback(
    (optimisticValue: A) => {
      if (!enabledRef.current) return
      addOptimistic(optimisticValue)
    },
    [addOptimistic]
  )

  return { value, add }
}

export default defineHook({
  use: 'useReactOptimistic',
  args: {
    value: 'any',
    mode: { type: 'string', options: ['replace', 'append'] },
    enabled: 'boolean'
  },
  result: {
    value: 'any',
    add: 'any'
  }
})
