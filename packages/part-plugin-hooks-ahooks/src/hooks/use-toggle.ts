/**
 * Ahooks `useToggle` hook unit (`plugins/hooks-ahooks/hooks/use-toggle.ts`, `parts R5`). Wraps
 * `ahooks@3.11.0` `useToggle` with bindable `value` and `toggle`/`setLeft`/`setRight` actions.
 */
import { useToggle as useAhooksToggle } from 'ahooks'
import { useCallback, useRef } from 'react'
import { defineHook } from '@migaia/part-host'

/** Arguments accepted by `useToggle`. */
export type IAhooksToggleArgs<T = boolean, U = T> = {
  /** Default (left) value. */
  readonly defaultValue?: T
  /** Alternate (right) value; defaults to logical negation of `defaultValue` when omitted. */
  readonly reverseValue?: U
  /** When `false`, toggle actions become no-ops (default `true`). */
  readonly enabled?: boolean
}

/** Result returned by `useToggle`. */
export type IAhooksToggleResult<T = boolean, U = T> = {
  /** Active toggled value. */
  readonly value: T | U
  /** Switches between left and right values. */
  readonly toggle: () => void
  /** Sets the state to the left (`defaultValue`) value. */
  readonly setLeft: () => void
  /** Sets the state to the right (`reverseValue`) value. */
  readonly setRight: () => void
}

/** Wraps ahooks `useToggle` returning `{ value, toggle, setLeft, setRight }`. */
export function useToggle<T = boolean, U = T>(
  args?: IAhooksToggleArgs<T, U>
): IAhooksToggleResult<T, U> {
  /** Underlying ahooks toggle tuple `[state, actions]`. */
  const [value, actions] = useAhooksToggle(args?.defaultValue as T, args?.reverseValue as U)
  /** Latest enabled flag kept in a ref for stable actions. */
  const enabledRef = useRef(args?.enabled !== false)
  enabledRef.current = args?.enabled !== false

  /** Toggles between left and right values when enabled. */
  const toggle = useCallback(() => {
    if (enabledRef.current) actions.toggle()
  }, [actions])

  /** Selects the left value when enabled. */
  const setLeft = useCallback(() => {
    if (enabledRef.current) actions.setLeft()
  }, [actions])

  /** Selects the right value when enabled. */
  const setRight = useCallback(() => {
    if (enabledRef.current) actions.setRight()
  }, [actions])

  return { value, toggle, setLeft, setRight }
}

export default defineHook({
  use: 'useToggle',
  args: {
    defaultValue: 'any',
    reverseValue: 'any',
    enabled: 'boolean'
  },
  result: {
    value: 'any',
    toggle: 'any',
    setLeft: 'any',
    setRight: 'any'
  }
})
