/**
 * React `useId` built-in hook unit (`plugins/hooks-react/hooks/id.ts`, HK41–HK69). Generates a
 * hydration-safe unique identifier bindable via `{ hook: '<as>', field: 'id' }`.
 */
import { useId } from 'react'
import { defineHook } from '@migaia/part-host'

/** Arguments accepted by `useReactId`. */
export type IReactIdArgs = {
  /** Optional prefix prepended to the React-generated identifier. */
  readonly prefix?: string
}

/** Result returned by `useReactId`. */
export type IReactIdResult = {
  /** Hydration-safe unique identifier string. */
  readonly id: string
}

/** Wraps React `useId()` and returns `{ id }`. */
export function useReactId(args?: IReactIdArgs): IReactIdResult {
  /** Stable unique identifier produced by React `useId`. */
  const rawId = useId()
  /** Prefixed or raw identifier string. */
  const id = args?.prefix ? `${args.prefix}-${rawId}` : rawId
  return { id }
}

export default defineHook({
  use: 'useReactId',
  args: {
    prefix: 'string'
  },
  result: {
    id: 'string'
  }
})
