/**
 * Ahooks `useCountDown` hook unit (`plugins/hooks-ahooks/hooks/use-countdown.ts`, `parts R5`).
 * Wraps `ahooks@3.11.0` `useCountDown` returning `{ countdown, seconds, reset }` and honoring
 * `enabled`.
 */
import { useCountDown as useAhooksCountDown } from 'ahooks'
import { useCallback, useRef, useState } from 'react'
import { defineHook } from '@migaia/part-host'

/** Arguments accepted by `useCountDown`. */
export type IAhooksCountDownArgs = {
  /** Initial countdown duration in milliseconds. */
  readonly leftTime?: number
  /** Target timestamp/date when `leftTime` is not provided. */
  readonly targetDate?: string | number | Date
  /** Tick interval in milliseconds (default `1000`). */
  readonly interval?: number
  /** Optional callback fired when countdown reaches zero. */
  readonly onEnd?: () => void
  /** When `false`, pauses the countdown timer (default `true`). */
  readonly enabled?: boolean
}

/** Result returned by `useCountDown`. */
export type IAhooksCountDownResult = {
  /** Remaining countdown time in milliseconds. */
  readonly countdown: number
  /** Remaining whole seconds rounded up (`Math.ceil(countdown / 1000)`). */
  readonly seconds: number
  /** Restarts the countdown using `nextLeftTime` or the configured initial duration/target. */
  readonly reset: (nextLeftTime?: number) => void
}

/** Computes a target timestamp from `args.leftTime` or `args.targetDate`. */
function resolveCountdownTarget(args?: IAhooksCountDownArgs): number | string | Date | undefined {
  if (typeof args?.leftTime === 'number' && args.leftTime > 0) {
    return Date.now() + args.leftTime
  }
  return args?.targetDate
}

/** Wraps ahooks `useCountDown` returning `{ countdown, seconds, reset }`. */
export function useCountDown(args?: IAhooksCountDownArgs): IAhooksCountDownResult {
  /** Active target timestamp driving ahooks `useCountDown`. */
  const [targetDate, setTargetDate] = useState<number | string | Date | undefined>(() =>
    resolveCountdownTarget(args)
  )
  /** Latest arguments kept in a ref so `reset` always reads current config. */
  const argsRef = useRef(args)
  argsRef.current = args
  /** True when the countdown is enabled. */
  const enabled = args?.enabled !== false

  /** Remaining milliseconds from ahooks `useCountDown` (paused via `undefined` when disabled). */
  const [countdown] = useAhooksCountDown({
    targetDate: enabled ? targetDate : undefined,
    interval: args?.interval ?? 1000,
    onEnd: args?.onEnd
  })

  /** Restarts the countdown with an optional override duration in milliseconds. */
  const reset = useCallback((nextLeftTime?: number) => {
    /** Current args snapshot from ref. */
    const current = argsRef.current
    if (current?.enabled === false) return
    if (typeof nextLeftTime === 'number' && nextLeftTime > 0) {
      setTargetDate(Date.now() + nextLeftTime)
      return
    }
    setTargetDate(resolveCountdownTarget(current))
  }, [])

  /** Total remaining seconds rounded up to the nearest integer. */
  const seconds = Math.ceil(countdown / 1000)

  return { countdown, seconds, reset }
}

export default defineHook({
  use: 'useCountDown',
  args: {
    leftTime: 'number',
    targetDate: 'any',
    interval: 'number',
    enabled: 'boolean'
  },
  result: {
    countdown: 'number',
    seconds: 'number',
    reset: 'any'
  }
})
