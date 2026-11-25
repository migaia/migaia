/**
 * Ahooks `useBoolean` hook unit (`plugins/hooks-ahooks/hooks/use-boolean.ts`, `parts R5`). Wraps
 * `ahooks@3.11.0` `useBoolean` with bindable `value` and callable boolean actions.
 */
import { useBoolean as useAhooksBoolean } from 'ahooks'
import { useCallback, useRef } from 'react'
import { defineHook } from '@migaia/part-host'

/** Arguments accepted by `useBoolean`. */
export type IAhooksBooleanArgs = {
  /** Initial boolean value (default `false`). */
  readonly initial?: boolean
  /** Alternate alias for initial boolean value. */
  readonly defaultValue?: boolean
  /** When `false`, state mutations via actions are ignored (default `true`). */
  readonly enabled?: boolean
}

/** Result returned by `useBoolean`. */
export type IAhooksBooleanResult = {
  /** Current boolean state. */
  readonly value: boolean
  /** Flips the current boolean value. */
  readonly toggle: () => void
  /** Sets the value to `true`. */
  readonly setTrue: () => void
  /** Sets the value to `false`. */
  readonly setFalse: () => void
}

/** Wraps ahooks `useBoolean` returning `{ value, toggle, setTrue, setFalse }`. */
export function useBoolean(args?: IAhooksBooleanArgs): IAhooksBooleanResult {
  /** Effective initial boolean flag. */
  const initial = args?.initial ?? args?.defaultValue ?? false
  /** Underlying ahooks boolean state and actions. */
  const [value, actions] = useAhooksBoolean(initial)
  /** Latest enabled flag kept in a ref so returned actions stay stable. */
  const enabledRef = useRef(args?.enabled !== false)
  enabledRef.current = args?.enabled !== false

  /** Toggles boolean state when enabled. */
  const toggle = useCallback(() => {
    if (enabledRef.current) actions.toggle()
  }, [actions])

  /** Sets boolean state to `true` when enabled. */
  const setTrue = useCallback(() => {
    if (enabledRef.current) actions.setTrue()
  }, [actions])

  /** Sets boolean state to `false` when enabled. */
  const setFalse = useCallback(() => {
    if (enabledRef.current) actions.setFalse()
  }, [actions])

  return { value, toggle, setTrue, setFalse }
}

export default defineHook({
  use: 'useBoolean',
  args: {
    initial: 'boolean',
    defaultValue: 'boolean',
    enabled: 'boolean'
  },
  result: {
    value: 'boolean',
    toggle: 'any',
    setTrue: 'any',
    setFalse: 'any'
  }
})
