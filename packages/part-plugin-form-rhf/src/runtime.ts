/**
 * Real `react-hook-form` runtime hooks with an in-house Standard Schema resolver
 * (`plugins/form-rhf/runtime.ts`). Provides isolated per-field subscriptions (`useRhfField` via
 * `useController`), isolated watch (`useRhfWatch` via `useWatch`), isolated submit/error linkage
 * (`useRhfSubmitState` via `useFormState`), discriminated-union branch unregistering, dependent
 * field triggers, ARIA helpers, and leave prompts.
 */
import { useEffect, useId, useRef } from 'react'
import {
  useController,
  useForm,
  useFormState,
  useWatch,
  type Control,
  type DefaultValues,
  type FieldPath,
  type FieldPathValue,
  type FieldValues
} from 'react-hook-form'
import { useI18nRuleText } from '@migaia/part-plugin-react/runtime'
import {
  attachRhfLeaveGuard,
  formatRhfValue,
  parseRhfInput,
  readNonSubscribingLinkage,
  resolveControllerResolver,
  revalidateShownErrors,
  runRhfSetField,
  runRhfSubmit,
  runRhfValidateFields,
  runSwitchBranch
} from './controller-ops.ts'
import {
  BeforeUnloadGuard,
  buildRhfErrorSummary,
  buildRhfFieldAria,
  computeRhfSubmitLinkage,
  rhfControlMetaRegistry,
  rhfErrorElementId
} from './helpers.ts'
import type {
  IRhfFieldOptions,
  IRhfFieldState,
  IRhfFormController,
  IRhfFormControllerOptions,
  IRhfSubmitState
} from './types.ts'

export {
  buildRhfErrorSummary,
  buildRhfFieldAria,
  collectInactiveBranchFields,
  computeRhfSubmitLinkage,
  FORM_RHF_ERROR_SOURCE,
  FormRhfErrorCode,
  isStandardSchemaV1,
  stripInactiveBranchFields,
  type IFormRhfError,
  type IRhfErrorEntry,
  type IRhfErrorSummary,
  type IRhfFieldAria,
  type IRhfFieldFormatter,
  type IRhfFieldParser,
  type IRhfSubmitLinkage
} from './helpers.ts'
export type {
  IRhfFieldOptions,
  IRhfFieldState,
  IRhfFormController,
  IRhfFormControllerOptions,
  IRhfSubmitResult,
  IRhfSubmitState
} from './types.ts'

/**
 * React hook owning a native `react-hook-form` controller backed by `standardSchemaResolver`. Does
 * not eagerly subscribe the host component to `formState` so 200-field forms isolate renders to the
 * single edited `useRhfField` leaf.
 */
export function useRhfFormController<T extends FieldValues = Record<string, unknown>>(
  options: IRhfFormControllerOptions<T>
): IRhfFormController<T> {
  /** Fallback React id for deterministic ARIA error element ids. */
  const reactId = useId()
  /** Effective form id prefix. */
  const formId = options.formId ?? `rhf-${reactId}`
  /** Rule message language of the page i18n runtime, when the form has one. */
  const ruleText = useI18nRuleText(options.i18n)
  /** Model-backed or schema-only resolver for this render (RHF reads the latest one). */
  const resolver = resolveControllerResolver<T>(options, ruleText)
  /**
   * Native RHF form instance (explicit `switchBranch` & `unregister` drop inactive branch fields
   * without stripping untouched defaults).
   */
  const form = useForm<T, any, T>({
    resolver,
    defaultValues: options.defaultValues,
    shouldUnregister: options.shouldUnregister ?? false,
    mode: options.mode ?? 'onSubmit'
  })
  /** Ref holding the latest options for stable helper invocation. */
  const optionsRef = useRef(options)
  optionsRef.current = options
  /** Ref holding the `beforeunload` dirty guard without re-rendering the form owner. */
  const guardRef = useRef<BeforeUnloadGuard | null>(null)
  if (guardRef.current === null) guardRef.current = new BeforeUnloadGuard()
  /**
   * Values of the last programmatic `setFieldValue` write per field, so an `onlyIfPristine` write
   * can tell its own earlier fill from a user edit.
   */
  const filledRef = useRef<Map<string, unknown> | null>(null)
  if (filledRef.current === null) filledRef.current = new Map()
  /** Programmatic-write record of this form. */
  const filled = filledRef.current

  /** Set of required fields built once per render for O(1) ARIA checks. */
  const requiredSet = new Set(options.requiredFields ?? [])
  rhfControlMetaRegistry.set(form.control, {
    formId,
    formatters: options.formatters ?? {},
    parsers: options.parsers ?? {},
    dependencies: options.dependencies ?? {},
    requiredFields: requiredSet,
    trigger: (names) => form.trigger(names as FieldPath<T>[])
  })

  /** Optional leave-prompt setting watched by the `beforeunload` effect. */
  const leavePrompt = options.leavePrompt
  useEffect(() => attachRhfLeaveGuard(form, guardRef.current, leavePrompt), [form, leavePrompt])
  useEffect(() => revalidateShownErrors(form), [form, ruleText])

  return {
    formId,
    control: form.control,
    form,
    register: form.register,
    unregister: form.unregister,
    trigger: form.trigger,
    setValue: form.setValue,
    getValues: form.getValues,
    reset: form.reset,
    get defaultValues(): DefaultValues<T> | undefined {
      return optionsRef.current.defaultValues
    },
    setFocus: form.setFocus,
    watch: form.watch,
    get valid(): boolean {
      return readNonSubscribingLinkage(form, optionsRef.current.requireDirtyToSubmit).valid
    },
    get submitting(): boolean {
      return readNonSubscribingLinkage(form, optionsRef.current.requireDirtyToSubmit).submitting
    },
    get dirty(): boolean {
      return readNonSubscribingLinkage(form, optionsRef.current.requireDirtyToSubmit).dirty
    },
    get canSubmit(): boolean {
      return readNonSubscribingLinkage(form, optionsRef.current.requireDirtyToSubmit).canSubmit
    },
    get disabledReason(): string | undefined {
      return readNonSubscribingLinkage(form, optionsRef.current.requireDirtyToSubmit).disabledReason
    },
    switchBranch: (nextBranch) => runSwitchBranch(form, optionsRef.current, nextBranch),
    triggerDeps: (fieldName) => {
      const deps = optionsRef.current.dependencies?.[fieldName]
      return deps !== undefined && deps.length > 0
        ? form.trigger(deps as FieldPath<T>[])
        : Promise.resolve(true)
    },
    formatValue: (fieldName, value) =>
      formatRhfValue(optionsRef.current.formatters, fieldName, value),
    parseInput: (fieldName, raw) => parseRhfInput(optionsRef.current.parsers, fieldName, raw),
    getFieldAria: (fieldName, opts) => {
      const errors = form.getErrors() as Readonly<Record<string, unknown>>
      const hasError = errors[fieldName] !== undefined
      const required = opts?.required ?? requiredSet.has(fieldName)
      return buildRhfFieldAria(formId, fieldName, hasError, required, opts?.describedBy)
    },
    getErrorSummary: () =>
      buildRhfErrorSummary(form.getErrors() as Readonly<Record<string, unknown>>),
    getSubmitLinkage: () =>
      readNonSubscribingLinkage(form, optionsRef.current.requireDirtyToSubmit),
    submit: (onValid, onInvalid, rootEl) =>
      runRhfSubmit(form, formId, optionsRef.current, onValid, onInvalid, rootEl),
    validateFields: (names, rootEl) => runRhfValidateFields(form, formId, names, rootEl),
    setFieldValue: (name, value, options) => runRhfSetField(form, filled, name, value, options)
  }
}

/**
 * Isolated per-field hook backed by native `react-hook-form` `useController`. Editing one field
 * re-renders ONLY the component calling `useRhfField` for that field.
 */
export function useRhfField<
  T extends FieldValues = Record<string, unknown>,
  TName extends FieldPath<T> = FieldPath<T>
>(
  control: Control<T>,
  name: TName,
  options?: IRhfFieldOptions<FieldPathValue<T, TName>>
): IRhfFieldState<FieldPathValue<T, TName>> {
  const { field, fieldState } = useController({
    control,
    name,
    defaultValue: options?.defaultValue
  })
  /** Optional metadata registered by `useRhfFormController` for `control`. */
  const meta = rhfControlMetaRegistry.get(control)
  /** Effective form id prefix for ARIA error element linkage. */
  const formId = meta?.formId ?? 'rhf'
  /** Active display formatter for this field. */
  const formatter = options?.format ?? meta?.formatters[name]
  /** Active raw input parser for this field. */
  const parser = options?.parse ?? meta?.parsers[name]
  /** Dependent fields re-validated whenever this field changes. */
  const deps = options?.dependencies ?? meta?.dependencies[name]
  /** Current error message string when invalid. */
  const error = typeof fieldState.error?.message === 'string' ? fieldState.error.message : undefined
  /** Display string derived from the typed field value. */
  const displayValue =
    formatter !== undefined
      ? formatter(field.value)
      : field.value == null
        ? ''
        : String(field.value)
  /** Whether this field is required for ARIA metadata. */
  const required = options?.required ?? meta?.requiredFields.has(name) ?? false

  return {
    name,
    value: field.value,
    displayValue,
    onChange: (nextValue) => {
      field.onChange(nextValue)
      if (deps !== undefined && deps.length > 0 && meta !== undefined) void meta.trigger(deps)
    },
    onInputChange: (raw) => {
      const parsed = parser !== undefined ? parser(raw) : raw
      field.onChange(parsed)
      if (deps !== undefined && deps.length > 0 && meta !== undefined) void meta.trigger(deps)
    },
    onBlur: field.onBlur,
    ref: field.ref,
    error,
    invalid: fieldState.invalid,
    isDirty: fieldState.isDirty,
    isTouched: fieldState.isTouched,
    errorId: rhfErrorElementId(formId, name),
    aria: buildRhfFieldAria(formId, name, fieldState.invalid, required, options?.describedBy)
  }
}

/** Isolated single-field watch hook backed by native `react-hook-form` `useWatch`. */
export function useRhfWatch<
  T extends FieldValues = Record<string, unknown>,
  TName extends FieldPath<T> = FieldPath<T>
>(control: Control<T>, name: TName): FieldPathValue<T, TName> {
  return useWatch({ control, name })
}

/**
 * Isolated confirm-button linkage and live-region error summary hook backed by native
 * `useFormState`. Subscribes only the submit footer/banner without re-rendering untouched fields.
 */
export function useRhfSubmitState<T extends FieldValues = Record<string, unknown>>(
  control: Control<T>,
  options?: { readonly requireDirty?: boolean }
): IRhfSubmitState {
  /** Native RHF isolated form-state subscription. */
  const state = useFormState({ control })
  /** Current form error map. */
  const errors = state.errors as Readonly<Record<string, unknown>>
  /** Structured live-region error summary. */
  const errorSummary = buildRhfErrorSummary(errors)
  /** Computed confirm-button linkage state. */
  const linkage = computeRhfSubmitLinkage({
    valid: errorSummary.count === 0,
    submitting: state.isSubmitting,
    dirty: state.isDirty,
    errorCount: errorSummary.count,
    requireDirty: options?.requireDirty
  })
  return {
    ...linkage,
    errorCount: errorSummary.count,
    errorSummary,
    errors
  }
}
