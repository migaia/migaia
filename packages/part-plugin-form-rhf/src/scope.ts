/**
 * `form-rhf` adapters to the engine-neutral form handles (`plugins/form-rhf/scope.ts`). Generated
 * metadata nodes call these with the `FormScopeContext` ref published by a `node.form` whose
 * `engine` is `rhf`; `current` is the `IRhfFormController`.
 */
import {
  fieldControlId,
  formStatusText,
  type IFormFieldHandle,
  type IFormStateHandle,
  type IFormSubmitOutcome
} from '@migaia/part-runtime'
import type { IFormScopeRef } from '@migaia/part-plugin-react/runtime'
import { useRhfField, useRhfSubmitState } from './runtime.ts'
import type { IRhfFormController } from './types.ts'

/** Adapts one native `useController` field to `IFormFieldHandle`. */
export function useRhfFieldHandle(scope: IFormScopeRef, name: string): IFormFieldHandle {
  /** RHF controller published by the owning form node. */
  const ctrl = scope.current as IRhfFormController
  /** Isolated RHF field subscription; re-renders only this field's node. */
  const field = useRhfField(ctrl.control, name)
  return {
    name,
    value: field.value,
    displayValue: field.displayValue,
    error: field.error,
    invalid: field.invalid,
    controlId: fieldControlId(ctrl.formId, name),
    errorId: field.errorId,
    ariaInvalid: field.aria['aria-invalid'] === true ? true : undefined,
    ariaDescribedBy: field.aria['aria-describedby'],
    ariaRequired: field.aria['aria-required'] === true ? true : undefined,
    onValueChange: field.onChange,
    onInputChange: field.onInputChange,
    onBlur: field.onBlur
  }
}

/** Subscribes to native `useFormState` for confirm-button linkage and the live error region. */
export function useRhfFormStateHandle(scope: IFormScopeRef): IFormStateHandle {
  /** RHF controller published by the owning form node. */
  const ctrl = scope.current as IRhfFormController
  /** Isolated form-state subscription. */
  const state = useRhfSubmitState(ctrl.control)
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
 * Runs RHF validation and submit; on failure RHF focuses the first invalid control inside the form
 * root.
 */
export async function submitRhfForm(scope: IFormScopeRef): Promise<IFormSubmitOutcome> {
  /** RHF controller published by the owning form node. */
  const ctrl = scope.current as IRhfFormController
  const result = await ctrl.submit(undefined, undefined, document.getElementById(ctrl.formId))
  return result.ok
    ? { ok: true, values: result.values }
    : { ok: false, errorCount: result.summary.count }
}

/**
 * Resets the RHF form to `values` (`reset` also replaces the default values used for dirty
 * tracking).
 */
export function resetRhfForm(
  scope: IFormScopeRef,
  values: Readonly<Record<string, unknown>>
): void {
  ;(scope.current as IRhfFormController).reset(values)
}
