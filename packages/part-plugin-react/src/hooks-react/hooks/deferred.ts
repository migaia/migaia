/**
 * React `useDeferredValue` built-in hook unit (`plugins/hooks-react/hooks/deferred.ts`, HK41–HK69).
 * Defers updates to a rapidly changing bound value so urgent interactions stay responsive.
 */
import { useDeferredValue } from 'react'
import { defineHook } from '@migaia/part-host'

/** Arguments accepted by `useReactDeferred`. */
export type IReactDeferredArgs<T = unknown> = {
  /** Source value to defer. */
  readonly value?: T
  /** Optional initial value used on the first render before deferring. */
  readonly initialValue?: T
  /** When `false`, returns the un-deferred `value` immediately (default `true`). */
  readonly enabled?: boolean
}

/** Result returned by `useReactDeferred`. */
export type IReactDeferredResult<T = unknown> = {
  /** Deferred value (or immediate `args.value` when disabled). */
  readonly value: T
}

/** Wraps React `useDeferredValue(args.value, args.initialValue)` and returns `{ value }`. */
export function useReactDeferred<T = unknown>(
  args?: IReactDeferredArgs<T>
): IReactDeferredResult<T> {
  /** Incoming source value passed to React `useDeferredValue`. */
  const rawValue = args?.value as T
  /** Deferred copy produced by React. */
  const deferred = useDeferredValue(rawValue, args?.initialValue)
  /** Active value honoring `args.enabled !== false`. */
  const value = args?.enabled === false ? rawValue : deferred
  return { value }
}

export default defineHook({
  use: 'useReactDeferred',
  args: {
    value: 'any',
    initialValue: 'any',
    enabled: 'boolean'
  },
  result: {
    value: 'any'
  }
})
