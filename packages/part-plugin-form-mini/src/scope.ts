/**
 * `form-mini` adapters to the engine-neutral form handles (`plugins/form-mini/scope.ts`). Generated
 * metadata nodes call these with the `FormScopeContext` ref published by a `node.form` whose
 * `engine` is `form-mini`; `current` is the `IMiniForm`.
 */
import { useEffect } from 'react'
import {
  fieldControlId,
  formStatusText,
  type IFormFieldHandle,
  type IFormStateHandle,
  type IFormSubmitOutcome,
  type IFormValidateOutcome
} from '@migaia/part-runtime'
import type { IFormScopeRef } from '@migaia/part-plugin-react/runtime'
import { focusMiniDomField } from './helpers.ts'
import { useMiniFormField, useMiniFormState } from './runtime.ts'
import type { IMiniForm } from './types.ts'

/** Returns the cleanup that unregisters `name` when its field node unmounts. */
function unregisterOnUnmount(form: IMiniForm, name: string): () => void {
  return () => form.unregister([name])
}

/** Adapts one `form-mini` field to `IFormFieldHandle`; unregisters the field when its node unmounts. */
export function useMiniFieldHandle(scope: IFormScopeRef, name: string): IFormFieldHandle {
  /** Mini form published by the owning form node. */
  const form = scope.current as IMiniForm
  /** Isolated field subscription. */
  const field = useMiniFormField(form, name)
  useEffect(() => unregisterOnUnmount(form, name), [form, name])
  return {
    name,
    value: field.value,
    displayValue: field.displayValue,
    error: field.error,
    invalid: field.invalid,
    controlId: fieldControlId(form.formId, name),
    errorId: field.errorId,
    ariaInvalid: field.aria['aria-invalid'] ? true : undefined,
    ariaDescribedBy: field.aria['aria-describedby'],
    ariaRequired: field.aria['aria-required'] === true ? true : undefined,
    onValueChange: field.onChange,
    onInputChange: field.onInputChange,
    onBlur: field.onBlur
  }
}

/** Subscribes to `form-mini` form-level status. */
export function useMiniFormStateHandle(scope: IFormScopeRef): IFormStateHandle {
  /** Form-level snapshot of the owning mini form. */
  const state = useMiniFormState(scope.current as IMiniForm)
  return {
    canSubmit: state.canSubmit,
    submitBlocked: state.canSubmit ? undefined : true,
    submitting: state.submitting,
    dirty: state.dirty,
    errorCount: state.errorCount,
    announcement: state.errorSummary.announcement,
    statusText: formStatusText(!state.submitting, state.errorCount, state.dirty)
  }
}

/**
 * Validates and submits a `form-mini` form; on failure it focuses the first invalid control in the
 * form root.
 */
export async function submitMiniForm(scope: IFormScopeRef): Promise<IFormSubmitOutcome> {
  /** Mini form published by the owning form node. */
  const form = scope.current as IMiniForm
  const result = await form.submit(undefined, document.getElementById(form.formId))
  return result.ok
    ? { ok: true, values: result.values }
    : { ok: false, errorCount: result.summary.count }
}

/** Resets the mini form to `values`. */
export function resetMiniForm(
  scope: IFormScopeRef,
  values: Readonly<Record<string, unknown>>
): void {
  ;(scope.current as IMiniForm).reset(values)
}

/** Number of `names` with an entry in `errors`, and the first of them in list order. */
function countInvalidNames(
  errors: Readonly<Record<string, string>>,
  names: readonly string[]
): { readonly count: number; readonly first: string | undefined } {
  /** Invalid listed fields counted so far. */
  let count = 0
  /** First invalid listed field. */
  let first: string | undefined
  for (const name of names) {
    if (errors[name] === undefined) continue
    count += 1
    first ??= name
  }
  return { count, first }
}

/**
 * Validates only `names` of a `form-mini` form (`validateForm` step), marks them touched and, on
 * failure, focuses the first invalid listed control in the form root.
 */
export async function validateMiniFields(
  scope: IFormScopeRef,
  names: readonly string[]
): Promise<IFormValidateOutcome> {
  /** Mini form published by the owning form node. */
  const form = scope.current as IMiniForm
  /** Error map after validating the listed fields. */
  const errors = await form.validate(names)
  for (const name of names) form.setTouched(name)
  /** Invalid listed fields. */
  const invalid = countInvalidNames(errors, names)
  if (invalid.first === undefined) return { ok: true }
  focusMiniDomField(document.getElementById(form.formId), form.formId, invalid.first)
  return { ok: false, errorCount: invalid.count }
}

/**
 * Writes `value` into `name` of a `form-mini` form (`setField` step); with `onlyIfPristine` a field
 * the user edited keeps its value.
 */
export function setMiniField(
  scope: IFormScopeRef,
  name: string,
  value: unknown,
  onlyIfPristine: boolean
): void {
  ;(scope.current as IMiniForm).setFieldValue(name, value, { onlyIfPristine })
}
