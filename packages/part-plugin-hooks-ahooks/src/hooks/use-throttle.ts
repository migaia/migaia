/**
 * Ahooks `useThrottle` hook unit (`plugins/hooks-ahooks/hooks/use-throttle.ts`, `parts R5`). Wraps
 * `ahooks@3.11.0` `useThrottle` returning `{ value }` and bypassing delay when `enabled ===
 * false`.
 */
import { useThrottle as useAhooksThrottle } from 'ahooks'
import { defineHook } from '@migaia/part-host'

/** Arguments accepted by `useThrottle`. */
export type IAhooksThrottleArgs<T = unknown> = {
  /** Input value to throttle. */
  readonly value?: T
  /** Throttle window in milliseconds (default `300`). */
  readonly wait?: number
  /** Update on the leading edge of the throttle window. */
  readonly leading?: boolean
  /** Update on the trailing edge of the throttle window. */
  readonly trailing?: boolean
  /** When `false`, returns `args.value` immediately without throttling (default `true`). */
  readonly enabled?: boolean
}

/** Result returned by `useThrottle`. */
export type IAhooksThrottleResult<T = unknown> = {
  /** Throttled value (or raw `args.value` when disabled). */
  readonly value: T
}

/** Wraps ahooks `useThrottle` returning `{ value }`. */
export function useThrottle<T = unknown>(args?: IAhooksThrottleArgs<T>): IAhooksThrottleResult<T> {
  /** Raw input value passed to ahooks `useThrottle`. */
  const rawValue = args?.value as T
  /** Throttled value from ahooks. */
  const throttled = useAhooksThrottle(rawValue, {
    wait: args?.wait ?? 300,
    leading: args?.leading,
    trailing: args?.trailing
  })
  /** Effective value honoring `args.enabled !== false`. */
  const value = args?.enabled === false ? rawValue : throttled
  return { value }
}

export default defineHook({
  use: 'useThrottle',
  args: {
    value: 'any',
    wait: 'number',
    leading: 'boolean',
    trailing: 'boolean',
    enabled: 'boolean'
  },
  result: {
    value: 'any'
  }
})
