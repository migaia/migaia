/**
 * React `useActionState` built-in hook unit (`plugins/hooks-react/hooks/action-state.ts`,
 * HK41–HK69). Manages form/action state and pending status with a `submit` dispatcher callable from
 * chains or forms.
 */
import { startTransition, useActionState, useCallback, useRef } from 'react'
import { defineHook } from '@migaia/part-host'

/** Arguments accepted by `useReactActionState`. */
export type IReactActionStateArgs<S = unknown, P = unknown> = {
  /** Initial state before the first action completes. */
  readonly initial?: S
  /** Optional reducer/async action computing next state from `(prevState, payload)`. */
  readonly action?: (prevState: Awaited<S>, payload: P) => S | Promise<S>
  /** Optional permalink URL forwarded to React `useActionState`. */
  readonly permalink?: string
  /** When `false`, `submit` becomes a no-op (default `true`). */
  readonly enabled?: boolean
}

/** Result returned by `useReactActionState`. */
export type IReactActionStateResult<S = unknown, P = unknown> = {
  /** Latest committed action state. */
  readonly state: Awaited<S>
  /** True while the submitted action is pending. */
  readonly isPending: boolean
  /** Dispatches a payload into the action inside a React transition. */
  readonly submit: (payload: P) => void
}

/** Default action reducer storing the incoming payload when defined, else preserving previous state. */
function defaultActionReducer<S, P>(prevState: Awaited<S>, payload: P): S {
  return (payload === undefined ? prevState : payload) as S
}

/** Invokes `formAction` inside `startTransition` so imperative event-chain calls never warn. */
function dispatchActionInTransition<P>(
  enabled: boolean,
  formAction: (payload: P) => void,
  payload: P
): void {
  if (!enabled) return
  startTransition(() => {
    formAction(payload)
  })
}

/** Wraps React 19 `useActionState(...)` and returns `{ state, isPending, submit }`. */
export function useReactActionState<S = unknown, P = unknown>(
  args?: IReactActionStateArgs<S, P>
): IReactActionStateResult<S, P> {
  /** Latest enabled flag kept in a ref for stable `submit`. */
  const enabledRef = useRef(args?.enabled !== false)
  enabledRef.current = args?.enabled !== false
  /** Latest custom action function kept in a ref. */
  const actionRef = useRef(args?.action)
  actionRef.current = args?.action

  /** React action state tuple `[state, formAction, isPending]`. */
  const [state, formAction, isPending] = useActionState<S, P>(
    (prevState, payload) =>
      actionRef.current !== undefined
        ? actionRef.current(prevState, payload)
        : defaultActionReducer(prevState, payload),
    args?.initial as Awaited<S>,
    args?.permalink
  )

  /** Stable submit callback wrapping `formAction` in a transition when enabled. */
  const submit = useCallback(
    (payload: P) => {
      dispatchActionInTransition(enabledRef.current, formAction, payload)
    },
    [formAction]
  )

  return { state, isPending, submit }
}

export default defineHook({
  use: 'useReactActionState',
  args: {
    initial: 'any',
    permalink: 'string',
    enabled: 'boolean'
  },
  result: {
    state: 'any',
    isPending: 'boolean',
    submit: 'any'
  }
})
