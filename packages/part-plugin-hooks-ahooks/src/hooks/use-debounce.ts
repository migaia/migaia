/**
 * Ahooks `useDebounce` hook unit (`plugins/hooks-ahooks/hooks/use-debounce.ts`, `parts R5`). Wraps
 * `ahooks@3.11.0` `useDebounce` returning `{ value }` and bypassing delay when `enabled ===
 * false`.
 */
import { useDebounce as useAhooksDebounce } from 'ahooks'
import { defineHook } from '@migaia/part-host'

/** Arguments accepted by `useDebounce`. */
export type IAhooksDebounceArgs<T = unknown> = {
  /** Input value to debounce. */
  readonly value?: T
  /** Debounce delay in milliseconds (default `300`). */
  readonly wait?: number
  /** Invoke on the leading edge of the timeout. */
  readonly leading?: boolean
  /** Invoke on the trailing edge of the timeout. */
  readonly trailing?: boolean
  /** Maximum delay before forcing an update in milliseconds. */
  readonly maxWait?: number
  /** When `false`, returns `args.value` immediately without debouncing (default `true`). */
  readonly enabled?: boolean
}

/** Result returned by `useDebounce`. */
export type IAhooksDebounceResult<T = unknown> = {
  /** Debounced value (or raw `args.value` when disabled). */
  readonly value: T
}

/** Wraps ahooks `useDebounce` returning `{ value }`. */
export function useDebounce<T = unknown>(args?: IAhooksDebounceArgs<T>): IAhooksDebounceResult<T> {
  /** Raw input value passed to ahooks `useDebounce`. */
  const rawValue = args?.value as T
  /** Debounced value from ahooks. */
  const debounced = useAhooksDebounce(rawValue, {
    wait: args?.wait ?? 300,
    leading: args?.leading,
    trailing: args?.trailing,
    maxWait: args?.maxWait
  })
  /** Effective value honoring `args.enabled !== false`. */
  const value = args?.enabled === false ? rawValue : debounced
  return { value }
}

export default defineHook({
  use: 'useDebounce',
  args: {
    value: 'any',
    wait: 'number',
    leading: 'boolean',
    trailing: 'boolean',
    maxWait: 'number',
    enabled: 'boolean'
  },
  result: {
    value: 'any'
  }
})
