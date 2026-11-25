/**
 * Zero-dependency 3rd form engine React hooks (`plugins/form-mini/runtime.ts`, D21 State R18 + D22
 * State R19). Re-exports `createMiniForm` and Standard Schema v1 helpers alongside `useMiniForm`,
 * `useMiniFormField` (1-field re-render isolation), and `useMiniFormState`.
 */
import { useEffect, useId, useRef, useSyncExternalStore } from 'react'
import { createMiniForm } from './engine.ts'
import type { IMiniFieldHandle, IMiniForm, IMiniFormOptions, IMiniFormSnapshot } from './types.ts'

export { createMiniForm } from './engine.ts'
export {
  buildMiniErrorSummary,
  buildMiniFieldAria,
  collectMiniInactiveBranches,
  FORM_MINI_ERROR_SOURCE,
  FormMiniErrorCode,
  isMiniStandardSchema,
  stripMiniInactiveBranches,
  validateMiniStandardSchema,
  type IFormMiniError,
  type IMiniErrorEntry,
  type IMiniErrorSummary,
  type IMiniFieldAria,
  type IMiniStandardIssue,
  type IMiniStandardResult,
  type IMiniStandardSchema,
  type IMiniValidationOutcome
} from './helpers.ts'
export type {
  IMiniFieldFormatter,
  IMiniFieldHandle,
  IMiniFieldParser,
  IMiniFieldSnapshot,
  IMiniForm,
  IMiniFormOptions,
  IMiniFormSnapshot,
  IMiniSubmitResult
} from './types.ts'

/**
 * React hook owning a stable `IMiniForm` instance without subscribing the parent to field edits.
 * Attaches the optional `beforeunload` leave prompt automatically while mounted.
 */
export function useMiniForm<T extends Readonly<Record<string, unknown>> = Record<string, unknown>>(
  options: IMiniFormOptions<T>
): IMiniForm<T> {
  /** Fallback React id for deterministic ARIA error ids. */
  const reactId = useId()
  /** Ref holding the lazily created `IMiniForm` instance for this mount. */
  const formRef = useRef<IMiniForm<T> | null>(null)
  if (formRef.current === null) {
    formRef.current = createMiniForm<T>({
      ...options,
      formId: options.formId ?? `mini-${reactId}`
    })
  }
  /** Active stable `IMiniForm` instance. */
  const form = formRef.current
  /** Optional leave-prompt setting. */
  const leavePrompt = options.leavePrompt
  useEffect(() => {
    if (!leavePrompt) return
    return form.attachLeavePrompt(typeof leavePrompt === 'string' ? leavePrompt : undefined)
  }, [form, leavePrompt])
  return form
}

/**
 * Subscribes a React component exclusively to one field of `form`. Editing any other field triggers
 * ZERO re-renders in this component.
 */
export function useMiniFormField<
  T extends Readonly<Record<string, unknown>>,
  K extends keyof T & string
>(form: IMiniForm<T>, field: K): IMiniFieldHandle<T[K]> {
  /** Isolated reactive snapshot for `field`. */
  const snapshot = useSyncExternalStore(
    (listener) => form.subscribeField(field, listener),
    () => form.getFieldSnapshot(field),
    () => form.getFieldSnapshot(field)
  )
  return {
    ...snapshot,
    onChange: (value) => form.setValue(field, value),
    onInputChange: (raw) => form.setInputValue(field, raw),
    onBlur: () => form.setTouched(field)
  }
}

/** Subscribes a React component (e.g. submit button or error banner) to form-level status. */
export function useMiniFormState<T extends Readonly<Record<string, unknown>>>(
  form: IMiniForm<T>
): IMiniFormSnapshot {
  return useSyncExternalStore(
    form.subscribeForm,
    () => form.getFormSnapshot(),
    () => form.getFormSnapshot()
  )
}
