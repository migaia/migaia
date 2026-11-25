/**
 * Ahooks `useInterval` hook unit (`plugins/hooks-ahooks/hooks/use-interval.ts`, `parts R5`). Wraps
 * `ahooks@3.11.0` `useInterval`, returning `{ ticks, running }` and pausing when `enabled ===
 * false`.
 */
import { useInterval as useAhooksInterval } from 'ahooks'
import { useCallback, useRef, useState } from 'react'
import { defineHook } from '@migaia/part-host'

/** Arguments accepted by `useInterval`. */
export type IAhooksIntervalArgs = {
  /** Interval period in milliseconds (default `1000`). */
  readonly delay?: number
  /** Run one tick immediately when started (default `false`). */
  readonly immediate?: boolean
  /** When `false`, pauses the interval timer cleanly (default `true`). */
  readonly enabled?: boolean
  /** Optional side-effect callback notified with the new monotonic tick count. */
  readonly onTick?: (ticks: number) => void
}

/** Result returned by `useInterval`. */
export type IAhooksIntervalResult = {
  /** Monotonic count of elapsed interval ticks. */
  readonly ticks: number
  /** True while the interval timer is actively scheduled. */
  readonly running: boolean
}

/** Default interval period in milliseconds. */
const DEFAULT_INTERVAL_MS = 1000

/**
 * Wraps ahooks `useInterval`, pausing when `args.enabled === false` and returning `{ ticks, running
 * }`.
 */
export function useInterval(args?: IAhooksIntervalArgs): IAhooksIntervalResult {
  /** Current tick count rendered to bindings. */
  const [ticks, setTicks] = useState(0)
  /** Mutable tick cursor keeping state updates pure and StrictMode-safe. */
  const ticksRef = useRef(0)
  /** Latest `onTick` callback kept in a ref. */
  const onTickRef = useRef(args?.onTick)
  onTickRef.current = args?.onTick

  /** Requested interval period in milliseconds. */
  const delay = args?.delay ?? DEFAULT_INTERVAL_MS
  /** True only when enabled and delay is a non-negative finite number. */
  const running = args?.enabled !== false && Number.isFinite(delay) && delay >= 0

  /** Stable interval callback advancing `ticks` by 1. */
  const handleTick = useCallback(() => {
    /** Next monotonic tick count. */
    const next = ticksRef.current + 1
    ticksRef.current = next
    setTicks(next)
    onTickRef.current?.(next)
  }, [])

  useAhooksInterval(handleTick, running ? delay : undefined, {
    immediate: args?.immediate
  })

  return { ticks, running }
}

export default defineHook({
  use: 'useInterval',
  args: {
    delay: 'number',
    immediate: 'boolean',
    enabled: 'boolean'
  },
  result: {
    ticks: 'number',
    running: 'boolean'
  }
})
