/**
 * React `useState` built-in hook unit (`plugins/hooks-react/hooks/state.ts`, HK41–HK69). Provides
 * node-local React state with bindable `value` and callable `set`/`reset` actions.
 */
import { useCallback, useRef, useState } from 'react'
import { defineHook } from '@migaia/part-host'

/** Arguments accepted by `useReactState`. */
export type IReactStateArgs<T = unknown> = {
  /** Initial state value used on mount and by `reset()`. */
  readonly initial?: T
  /** When `false`, `set` and `reset` become no-ops (default `true`). */
  readonly enabled?: boolean
}

/** Result returned by `useReactState`. */
export type IReactStateResult<T = unknown> = {
  /** Current local state value. */
  readonly value: T
  /** Updates local state to a new value or updater function. */
  readonly set: (next: T | ((prev: T) => T)) => void
  /** Resets local state back to `args.initial`. */
  readonly reset: () => void
}

/** Wraps React `useState(args.initial)` and returns `{ value, set, reset }`. */
export function useReactState<T = unknown>(args?: IReactStateArgs<T>): IReactStateResult<T> {
  /** React local state value and setter. */
  const [value, setValue] = useState<T>(args?.initial as T)
  /** Latest initial value kept in a ref for `reset()`. */
  const initialRef = useRef<T>(args?.initial as T)
  initialRef.current = args?.initial as T
  /** Latest enabled flag kept in a ref for stable callbacks. */
  const enabledRef = useRef(args?.enabled !== false)
  enabledRef.current = args?.enabled !== false

  /** Stable setter updating state when enabled. */
  const set = useCallback((next: T | ((prev: T) => T)) => {
    if (!enabledRef.current) return
    setValue(next)
  }, [])

  /** Stable reset action restoring `args.initial` when enabled. */
  const reset = useCallback(() => {
    if (!enabledRef.current) return
    setValue(initialRef.current)
  }, [])

  return { value, set, reset }
}

export default defineHook({
  use: 'useReactState',
  args: {
    initial: 'any',
    enabled: 'boolean'
  },
  result: {
    value: 'any',
    set: 'any',
    reset: 'any'
  }
})
