/**
 * Ahooks `useLocalStorageState` hook unit (`plugins/hooks-ahooks/hooks/use-local-storage-state.ts`,
 * `parts R5`). Wraps `ahooks@3.11.0` `useLocalStorageState` returning `{ value, set }` while
 * honoring `enabled`.
 */
import { useLocalStorageState as useAhooksLocalStorageState } from 'ahooks'
import { useCallback, useRef } from 'react'
import { defineHook } from '@migaia/part-host'

/** Arguments accepted by `useLocalStorageState`. */
export type IAhooksLocalStorageArgs<T = unknown> = {
  /** LocalStorage key name (default `'partom:local-state'`). */
  readonly key?: string
  /** Fallback value when the storage key is absent or disabled. */
  readonly defaultValue?: T
  /** Sync changes across browser tabs via storage events. */
  readonly listenStorageChange?: boolean
  /** When `false`, reads fall back to `defaultValue` and `set` is a no-op (default `true`). */
  readonly enabled?: boolean
}

/** Result returned by `useLocalStorageState`. */
export type IAhooksLocalStorageResult<T = unknown> = {
  /** Current persisted value (or `defaultValue` when disabled). */
  readonly value: T | undefined
  /** Persists a new value (or updater result) to localStorage when enabled. */
  readonly set: (next: T | ((prev?: T) => T) | undefined) => void
}

/** Default storage key used when `args.key` is omitted. */
const DEFAULT_STORAGE_KEY = 'partom:local-state'

/** Wraps ahooks `useLocalStorageState` returning `{ value, set }`. */
export function useLocalStorageState<T = unknown>(
  args?: IAhooksLocalStorageArgs<T>
): IAhooksLocalStorageResult<T> {
  /** Effective localStorage key. */
  const storageKey = args?.key && args.key.length > 0 ? args.key : DEFAULT_STORAGE_KEY
  /** Active enabled flag. */
  const enabled = args?.enabled !== false
  /** Latest enabled flag kept in a ref for stable `set` callback. */
  const enabledRef = useRef(enabled)
  enabledRef.current = enabled

  /** Underlying ahooks storage state and setter. */
  const [stored, setStored] = useAhooksLocalStorageState<T | undefined>(storageKey, {
    defaultValue: args?.defaultValue,
    listenStorageChange: args?.listenStorageChange
  })

  /** Stable setter persisting updates only while enabled. */
  const set = useCallback(
    (next: T | ((prev?: T) => T) | undefined) => {
      if (!enabledRef.current) return
      setStored(next)
    },
    [setStored]
  )

  return {
    value: enabled ? stored : args?.defaultValue,
    set
  }
}

export default defineHook({
  use: 'useLocalStorageState',
  args: {
    key: 'string',
    defaultValue: 'any',
    listenStorageChange: 'boolean',
    enabled: 'boolean'
  },
  result: {
    value: 'any',
    set: 'any'
  }
})
