/**
 * React `useTransition` built-in hook unit (`plugins/hooks-react/hooks/transition.ts`, HK41–HK69).
 * Exposes pending state and a `start` action callable from event chains.
 */
import { useCallback, useRef, useTransition } from 'react'
import { defineHook } from '@migaia/part-host'

/** Arguments accepted by `useReactTransition`. */
export type IReactTransitionArgs = {
  /** Optional default task executed when `start()` is invoked without a callback. */
  readonly onStart?: () => void | Promise<void>
  /** When `false`, `start` becomes a no-op (default `true`). */
  readonly enabled?: boolean
}

/** Result returned by `useReactTransition`. */
export type IReactTransitionResult = {
  /** True while a transition scheduled via `start` is pending. */
  readonly isPending: boolean
  /** Schedules a non-urgent transition task. */
  readonly start: (task?: () => void | Promise<void>) => void
}

/** Wraps React `useTransition()` and returns `{ isPending, start }`. */
export function useReactTransition(args?: IReactTransitionArgs): IReactTransitionResult {
  /** React transition pending flag and starter function. */
  const [isPending, startTransition] = useTransition()
  /** Latest enabled flag kept in a ref so `start` stays referentially stable. */
  const enabledRef = useRef(args?.enabled !== false)
  enabledRef.current = args?.enabled !== false
  /** Latest fallback task kept in a ref for zero-arg invocations. */
  const fallbackRef = useRef(args?.onStart)
  fallbackRef.current = args?.onStart

  /** Stable action dispatching a transition when enabled. */
  const start = useCallback(
    (task?: () => void | Promise<void>) => {
      if (!enabledRef.current) return
      /** Effective transition body from caller or configured fallback. */
      const runner = typeof task === 'function' ? task : fallbackRef.current
      if (typeof runner === 'function') startTransition(runner)
    },
    [startTransition]
  )

  return { isPending, start }
}

export default defineHook({
  use: 'useReactTransition',
  args: {
    enabled: 'boolean'
  },
  result: {
    isPending: 'boolean',
    start: 'any'
  }
})
