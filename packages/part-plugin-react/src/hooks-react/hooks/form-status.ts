/**
 * React `useFormStatus` built-in hook unit (`plugins/hooks-react/hooks/form-status.ts`, HK41–HK69).
 * Reads submission status from the nearest ancestor `<form>` via `react-dom`.
 */
import { useFormStatus } from 'react-dom'
import { defineHook } from '@migaia/part-host'

/** Result returned by `useReactFormStatus`. */
export type IReactFormStatusResult = {
  /** True while the parent `<form>` action is currently submitting. */
  readonly pending: boolean
  /** HTTP method of the active submission, or `null` when idle. */
  readonly method: string | null
  /** Action string or handler function of the active submission, or `null` when idle. */
  readonly action: string | ((formData: FormData) => void | Promise<void>) | null
}

/** Wraps `useFormStatus()` from `react-dom` and returns `{ pending, method, action }`. */
export function useReactFormStatus(): IReactFormStatusResult {
  /** Live parent form submission status from React DOM. */
  const status = useFormStatus()
  return {
    pending: status.pending,
    method: status.method ?? null,
    action: status.action ?? null
  }
}

export default defineHook({
  use: 'useReactFormStatus',
  result: {
    pending: 'boolean',
    method: 'string',
    action: 'any'
  }
})
