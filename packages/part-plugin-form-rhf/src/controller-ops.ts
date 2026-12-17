/**
 * Native `react-hook-form` controller operations (`plugins/form-rhf/controller-ops.ts`): Standard
 * Schema resolver wiring, discriminated-union branch switching, non-subscribing linkage,
 * focus-first-invalid submit execution, and leave-prompt subscription.
 */
import type {
  IFieldRuleText,
  IFormSetFieldOptions,
  IFormValidateOutcome,
  IStandardSchemaV1
} from '@migaia/part-runtime'
import type {
  FieldErrors,
  FieldPath,
  FieldPathValue,
  FieldValues,
  Resolver,
  ResolverOptions,
  UseFormReturn
} from 'react-hook-form'
import {
  BeforeUnloadGuard,
  buildRhfErrorSummary,
  collectInactiveBranchFields,
  computeRhfSubmitLinkage,
  createFormRhfError,
  focusInvalidDomField,
  FormRhfErrorCode,
  isStandardSchemaV1,
  stripInactiveBranchFields,
  type IRhfErrorSummary,
  type IRhfFieldFormatter,
  type IRhfFieldParser,
  type IRhfSubmitLinkage
} from './helpers.ts'
import { resolveModelRules, type IRhfModelRules } from './model-resolver.ts'
import { createStandardSchemaResolver } from './standard-resolver.ts'
import type { IRhfFormControllerOptions, IRhfSubmitResult } from './types.ts'

/** Mutable outcome box populated by `executeValidSubmit` / `executeInvalidSubmit`. */
type IRhfSubmitBox<T extends FieldValues> = {
  result?: IRhfSubmitResult<T>
  error?: unknown
}

/**
 * Builds a validated RHF `standardSchemaResolver` or returns `undefined` when no schema is
 * provided.
 */
export function resolveSchemaOption<T extends FieldValues>(
  schema: IRhfFormControllerOptions<T>['schema']
): Resolver<T> | undefined {
  if (schema === undefined) return undefined
  if (!isStandardSchemaV1(schema)) {
    throw createFormRhfError(
      FormRhfErrorCode.INVALID_SCHEMA,
      'form-rhf requires a Standard Schema v1 schema exposing "~standard.validate"'
    )
  }
  return createStandardSchemaResolver<T>(schema as IStandardSchemaV1)
}

/** Runs RHF `switchBranch`: unregisters inactive branch fields and sets the discriminator value. */
export function runSwitchBranch<T extends FieldValues>(
  form: UseFormReturn<T>,
  options: IRhfFormControllerOptions<T>,
  nextBranch: string
): readonly string[] {
  if (options.discriminator === undefined) {
    throw createFormRhfError(
      FormRhfErrorCode.DISCRIMINATOR_MISSING,
      'switchBranch requires a configured discriminator field'
    )
  }
  /** Inactive branch field names to remove from form state and submission payload. */
  const inactive = options.branchFields
    ? collectInactiveBranchFields(options.branchFields, nextBranch)
    : []
  if (inactive.length > 0) {
    form.unregister(inactive as FieldPath<T>[], {
      keepValue: false,
      keepError: false,
      keepDirty: false,
      keepTouched: false,
      keepDefaultValue: false
    })
  }
  form.setValue(options.discriminator, nextBranch as FieldPathValue<T, FieldPath<T>>, {
    shouldDirty: true,
    shouldValidate: true
  })
  return inactive
}

/** Reads non-subscribing submit linkage from `form` internals and stored errors. */
export function readNonSubscribingLinkage<T extends FieldValues>(
  form: UseFormReturn<T>,
  requireDirty?: boolean
): IRhfSubmitLinkage {
  /** Stored RHF form errors without triggering Proxy subscription on the caller. */
  const errors = form.getErrors() as Readonly<Record<string, unknown>>
  /** Raw RHF internal form state flags without triggering Proxy subscription. */
  const rawState = form.control._formState
  /** Computed dirty state bypassing RHF lazy Proxy tracking so the host does not subscribe. */
  const isDirty =
    rawState.isDirty ||
    (typeof form.control._getDirty === 'function' ? form.control._getDirty() : false)
  /** Total currently recorded field errors. */
  const errorCount = buildRhfErrorSummary(errors).count
  return computeRhfSubmitLinkage({
    valid: errorCount === 0,
    submitting: rawState.isSubmitting,
    dirty: isDirty,
    errorCount,
    requireDirty
  })
}

/**
 * Handles a valid RHF submit: strips inactive branch fields and runs `onValid` with coded error
 * capture.
 */
async function executeValidSubmit<T extends FieldValues>(
  rawValues: T,
  options: IRhfFormControllerOptions<T>,
  box: IRhfSubmitBox<T>,
  onValid?: (values: T) => void | Promise<void>
): Promise<void> {
  /** Validated payload stripped of inactive discriminated-union branch fields. */
  const cleaned = stripInactiveBranchFields(rawValues, options.discriminator, options.branchFields)
  /** Active submit callback. */
  const runner = onValid ?? options.onSubmit
  try {
    if (runner !== undefined) await runner(cleaned)
    box.result = { ok: true, values: cleaned }
  } catch (error) {
    box.error = createFormRhfError(
      FormRhfErrorCode.SUBMIT_FAILED,
      `form submission failed: ${error instanceof Error ? error.message : String(error)}`,
      error
    )
  }
}

/** Handles an invalid RHF submit: focuses first invalid field and constructs live-region summary. */
function executeInvalidSubmit<T extends FieldValues>(
  form: UseFormReturn<T>,
  formId: string,
  options: IRhfFormControllerOptions<T>,
  errors: FieldErrors<T>,
  box: IRhfSubmitBox<T>,
  onInvalid?: (errors: FieldErrors<T>, summary: IRhfErrorSummary) => void,
  rootEl?: Element | null
): void {
  /** Structured error summary with live-region announcement. */
  const summary = buildRhfErrorSummary(errors as Readonly<Record<string, unknown>>)
  if (summary.firstField !== undefined) {
    try {
      form.setFocus(summary.firstField as FieldPath<T>)
    } catch {
      // Fallback to DOM focus when field is controlled without an RHF DOM ref.
    }
    focusInvalidDomField(rootEl, formId, summary.firstField)
  }
  /** Active invalid-submit callback. */
  const invalidHandler = onInvalid ?? options.onInvalid
  if (invalidHandler !== undefined) invalidHandler(errors, summary)
  box.result = { ok: false, errors, summary }
}

/**
 * Runs RHF `handleSubmit`, strips inactive branch fields on success, and focuses first invalid on
 * failure.
 */
export async function runRhfSubmit<T extends FieldValues>(
  form: UseFormReturn<T>,
  formId: string,
  options: IRhfFormControllerOptions<T>,
  onValid?: (values: T) => void | Promise<void>,
  onInvalid?: (errors: FieldErrors<T>, summary: IRhfErrorSummary) => void,
  rootEl?: Element | null
): Promise<IRhfSubmitResult<T>> {
  /** Shared outcome box populated by the single-level RHF submit callbacks. */
  const box: IRhfSubmitBox<T> = {}
  await form.handleSubmit(
    (rawValues) => executeValidSubmit(rawValues, options, box, onValid),
    (errors) => executeInvalidSubmit(form, formId, options, errors, box, onInvalid, rootEl)
  )()
  if (box.error !== undefined) throw box.error
  if (box.result !== undefined) return box.result
  /** Fallback error summary when RHF aborted without invoking either callback. */
  const fallbackErrors = form.getErrors()
  return {
    ok: false,
    errors: fallbackErrors,
    summary: buildRhfErrorSummary(fallbackErrors as Readonly<Record<string, unknown>>)
  }
}

/**
 * Attaches the `beforeunload` leave guard subscribed to RHF `isDirty` without re-rendering the
 * host.
 */
export function attachRhfLeaveGuard<T extends FieldValues>(
  form: UseFormReturn<T>,
  guard: BeforeUnloadGuard | null,
  leavePrompt: boolean | string | undefined
): (() => void) | undefined {
  if (!leavePrompt || guard === null) return undefined
  guard.setDirty(form.control._formState.isDirty)
  guard.attach(typeof leavePrompt === 'string' ? leavePrompt : undefined)
  /** Non-rerendering RHF state subscription keeping `#dirty` in sync. */
  const unsubscribe = form.subscribe({
    formState: { isDirty: true },
    callback: (data) => {
      if (typeof data.isDirty === 'boolean') guard.setDirty(data.isDirty)
    }
  })
  return () => {
    unsubscribe()
    guard.detach()
  }
}

/** Formats a field value with `formatters[name]` or string fallback. */
export function formatRhfValue(
  formatters: Readonly<Record<string, IRhfFieldFormatter>> | undefined,
  fieldName: string,
  value: unknown
): string {
  /** Registered display formatter for `fieldName`. */
  const formatter = formatters?.[fieldName]
  if (formatter !== undefined) return formatter(value)
  if (value === undefined || value === null) return ''
  return String(value)
}

/** Parses a raw input string with `parsers[name]` or identity fallback. */
export function parseRhfInput(
  parsers: Readonly<Record<string, IRhfFieldParser>> | undefined,
  fieldName: string,
  raw: string
): unknown {
  /** Registered input parser for `fieldName`. */
  const parser = parsers?.[fieldName]
  return parser !== undefined ? parser(raw) : raw
}

/** Number of `names` showing an error in `form`, and the first of them in list order. */
function countInvalidFields<T extends FieldValues>(
  form: UseFormReturn<T>,
  names: readonly string[]
): { readonly count: number; readonly first: string | undefined } {
  /** Invalid listed fields counted so far. */
  let count = 0
  /** First invalid listed field. */
  let first: string | undefined
  for (const name of names) {
    if (!form.getFieldState(name as FieldPath<T>).invalid) continue
    count += 1
    first ??= name
  }
  return { count, first }
}

/**
 * Validates only `names` with `trigger` (`shouldFocus` focuses fields holding an RHF ref), then
 * focuses the first invalid listed control inside `rootEl` for controlled fields without a ref.
 * Yields `{ ok: true }` or `{ ok: false, errorCount }`.
 */
export async function runRhfValidateFields<T extends FieldValues>(
  form: UseFormReturn<T>,
  formId: string,
  names: readonly string[],
  rootEl?: Element | null
): Promise<IFormValidateOutcome> {
  await form.trigger(names as FieldPath<T>[], { shouldFocus: true })
  /** Invalid listed fields after validation. */
  const invalid = countInvalidFields(form, names)
  if (invalid.first === undefined) return { ok: true }
  focusInvalidDomField(rootEl, formId, invalid.first)
  return { ok: false, errorCount: invalid.count }
}

/**
 * True when the user has not edited `name`: RHF does not count it dirty against its default, or it
 * still holds the value the last programmatic write (`filled`) left there.
 */
function isRhfFieldPristine<T extends FieldValues>(
  form: UseFormReturn<T>,
  filled: ReadonlyMap<string, unknown>,
  name: string
): boolean {
  if (!form.getFieldState(name as FieldPath<T>).isDirty) return true
  return filled.has(name) && Object.is(form.getValues(name as FieldPath<T>), filled.get(name))
}

/**
 * Programmatic write of `name` (`setField` step), recorded in `filled` so later `onlyIfPristine`
 * writes can tell it from a user edit. A field already showing an error is re-validated.
 */
export function runRhfSetField<T extends FieldValues>(
  form: UseFormReturn<T>,
  filled: Map<string, unknown>,
  name: string,
  value: unknown,
  options?: IFormSetFieldOptions
): boolean {
  if (options?.onlyIfPristine === true && !isRhfFieldPristine(form, filled, name)) return false
  filled.set(name, value)
  form.setValue(name as FieldPath<T>, value as FieldPathValue<T, FieldPath<T>>, {
    shouldDirty: true,
    shouldValidate: form.getFieldState(name as FieldPath<T>).invalid
  })
  return true
}

/**
 * Resolver of a controller: with `model` the model-backed resolver (declarative rules, validator
 * exports and the schema, messages in `ruleText`); otherwise the schema resolver alone. An invalid
 * schema throws `INVALID_SCHEMA` either way.
 */
export function resolveControllerResolver<T extends FieldValues>(
  options: IRhfFormControllerOptions<T>,
  ruleText: IFieldRuleText | undefined
): Resolver<T> | undefined {
  /** Schema resolver; also checks the schema is a Standard Schema. */
  const schemaResolver = resolveSchemaOption<T>(options.schema)
  /** Model whose declarative rules apply. */
  const model = options.model
  if (model === undefined) return schemaResolver
  /** Rules read by the model resolver for this render. */
  const rules: IRhfModelRules = {
    model,
    fieldValidators: options.fieldValidators,
    formValidator: options.formValidator,
    discriminator: options.discriminator,
    branchFields: options.branchFields,
    schema: options.schema,
    ruleText
  }
  return (values, context, resolverOptions) =>
    resolveModelRules(
      rules,
      values,
      context,
      resolverOptions as ResolverOptions<FieldValues>
    ) as ReturnType<Resolver<T>>
}

/** Re-validates the fields showing an error, so their messages follow a new rule language. */
export function revalidateShownErrors<T extends FieldValues>(form: UseFormReturn<T>): void {
  /** Fields with an error now. */
  const shown = Object.keys(form.getErrors() as Readonly<Record<string, unknown>>)
  if (shown.length > 0) void form.trigger(shown as FieldPath<T>[])
}
