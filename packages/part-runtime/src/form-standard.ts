/**
 * Standard Schema v1 validation dynamic form accessibility helpers
 * (`framework/core/form-standard.ts`). Zero external validation library imports: duck-types the
 * `'~standard'` spec directly.
 */
import { formRuleText } from './text.ts'
import type { IModelConfig, IModelFieldSpec } from './types.ts'

/** Custom per-field validator returning an error message string or `undefined` when valid. */
export type IFieldValidator = (
  value: unknown,
  values: Readonly<Record<string, unknown>>
) => string | undefined

/** Custom form-level validator returning a map of `field -> errorMessage` or `undefined`. */
export type IFormValidator = (
  values: Readonly<Record<string, unknown>>
) => Readonly<Record<string, string>> | undefined

/** Formats a typed model field value into a display string. */
export type IFieldFormatter = (value: unknown) => string

/** Parses a raw user input string back into a typed model field value. */
export type IFieldParser = (raw: string) => unknown

/** Reactive snapshot exposed by `FormRuntime` and `useFormModel`. */
export type IFormSnapshot<
  T extends Readonly<Record<string, unknown>> = Readonly<Record<string, unknown>>
> = {
  readonly values: T
  readonly errors: Readonly<Record<string, string>>
  readonly touched: Readonly<Record<string, boolean>>
  readonly dirty: boolean
  readonly valid: boolean
  readonly submitting: boolean
  readonly submitted: boolean
}

/** Isolated per-field reactive snapshot returned by `FormRuntime.getFieldSnapshot` / `useFormField`. */
export type IFormFieldSnapshot<V = unknown> = {
  readonly field: string
  readonly value: V
  readonly formattedValue: string
  readonly error: string | undefined
  readonly touched: boolean
  readonly registered: boolean
  readonly aria: IFieldAriaProps
}

/**
 * Language of the field messages: the page locale (`zh-CN`, `en`, ...) for the built-in rule texts,
 * and `label`, how a field label or a declared field message is shown, so one that is a message key
 * appears as its text in that locale.
 */
export type IFieldRuleText = {
  readonly locale: string
  readonly label: (label: string) => string
}

/** Built-in rule messages of one language (`formRuleText.en` or `formRuleText.zh`). */
export type IFormRuleTable = (typeof formRuleText)[keyof typeof formRuleText]

/** Options for constructing a `FormRuntime` instance. */
export type IFormRuntimeOptions<T extends Readonly<Record<string, unknown>>> = {
  /** Language of the built-in rule messages; English with labels as written when absent. */
  readonly ruleText?: IFieldRuleText
  readonly initialValues?: Partial<T>
  readonly fieldValidators?: Readonly<Record<string, IFieldValidator>>
  readonly fieldFormatters?: Readonly<Record<string, IFieldFormatter>>
  readonly fieldParsers?: Readonly<Record<string, IFieldParser>>
  readonly formValidator?: IFormValidator
  readonly schema?: unknown
  readonly dependencies?: Readonly<Record<string, readonly string[]>>
  readonly formId?: string
  readonly onSubmit?: (values: T) => void | Promise<void>
  /**
   * When true every field starts unregistered and joins validation/submission only once its control
   * mounts (metadata `field` nodes).
   */
  readonly registerOnMount?: boolean
}

/** One path segment inside a Standard Schema v1 issue. */
export type IStandardSchemaPathSegment =
  | string
  | number
  | symbol
  | { readonly key: string | number | symbol }

/** One validation issue returned by a Standard Schema v1 `validate` call. */
export type IStandardSchemaIssue = {
  readonly message: string
  readonly path?: readonly IStandardSchemaPathSegment[]
}

/** Sync or async return shape of a Standard Schema v1 `validate` call. */
export type IStandardSchemaResult<T = unknown> =
  | { readonly value: T; readonly issues?: undefined }
  | { readonly issues: readonly IStandardSchemaIssue[] }

/** Duck-typed Standard Schema v1 contract (`zod@4`, `valibot@1`, `arktype`, etc.). */
export type IStandardSchemaV1<T = unknown> = {
  readonly '~standard': {
    readonly version: 1
    readonly vendor: string
    readonly validate: (
      value: unknown
    ) => IStandardSchemaResult<T> | Promise<IStandardSchemaResult<T>>
  }
}

/** Outcome normalized from `validateStandardSchema`. */
export type IStandardValidationOutcome<T = unknown> = {
  readonly ok: boolean
  readonly value?: T
  readonly errors: Readonly<Record<string, string>>
}

/** Derived ARIA attributes for a form field control. */
export type IFieldAriaProps = {
  readonly 'aria-invalid'?: true
  readonly 'aria-describedby'?: string
  readonly 'aria-required'?: true
}

/** Live-region validation summary announced on failed form submit. */
export type IFormErrorSummary = {
  readonly count: number
  readonly message: string
  readonly fields: readonly string[]
}

/** Confirm/submit button linkage state derived from form snapshot. */
export type ISubmitControlState = {
  readonly canSubmit: boolean
  readonly disabledReason?: string
  readonly 'aria-disabled'?: true
}

/** True when `candidate` implements the Standard Schema v1 `'~standard'` contract. */
export function isStandardSchema<T = unknown>(
  candidate: unknown
): candidate is IStandardSchemaV1<T> {
  if (candidate === null || (typeof candidate !== 'object' && typeof candidate !== 'function'))
    return false
  if (!('~standard' in candidate)) return false
  /** Standard Schema metadata block attached to the schema object. */
  const std = (candidate as { readonly '~standard'?: unknown })['~standard']
  if (std === null || typeof std !== 'object') return false
  return typeof (std as { readonly validate?: unknown }).validate === 'function'
}

/** Converts a Standard Schema issue `path` into a dot-separated field name (defaults to `'_form'`). */
function formatIssuePath(path: readonly IStandardSchemaPathSegment[] | undefined): string {
  if (path === undefined || path.length === 0) return '_form'
  /** Normalized string path segments. */
  const parts: string[] = []
  for (const seg of path) {
    if (typeof seg === 'object' && seg !== null && 'key' in seg) {
      parts.push(String(seg.key))
    } else {
      parts.push(String(seg))
    }
  }
  return parts.length > 0 ? parts.join('.') : '_form'
}

/** Normalizes a raw `IStandardSchemaResult` into `{ ok, value?, errors }`. */
export function normalizeStandardResult<T>(
  raw: IStandardSchemaResult<T>
): IStandardValidationOutcome<T> {
  if (raw.issues === undefined || raw.issues.length === 0) {
    return { ok: true, value: 'value' in raw ? raw.value : undefined, errors: {} }
  }
  /** First error message recorded per field path. */
  const errors: Record<string, string> = {}
  for (const issue of raw.issues) {
    const field = formatIssuePath(issue.path)
    if (!(field in errors)) errors[field] = issue.message
  }
  return { ok: false, errors }
}

/**
 * Validates `value` against any Standard Schema v1 object (`zod`, `valibot`, etc.) with zero
 * third-party imports in `framework/`. Preserves synchronous return when the schema is
 * synchronous.
 */
export function validateStandardSchema<T = unknown>(
  schema: IStandardSchemaV1<T>,
  value: unknown
): IStandardValidationOutcome<T> | Promise<IStandardValidationOutcome<T>> {
  /** Raw sync or async validation result from the schema's `'~standard'.validate`. */
  const raw = schema['~standard'].validate(value)
  if (raw instanceof Promise || (typeof raw === 'object' && raw !== null && 'then' in raw)) {
    return Promise.resolve(raw).then((resolved) => normalizeStandardResult(resolved))
  }
  return normalizeStandardResult(raw)
}

/**
 * Builds derived ARIA attributes (`aria-invalid`, `aria-describedby`, `aria-required`) for one
 * field.
 */
export function buildFieldAria(
  field: string,
  spec: IModelFieldSpec | undefined,
  error: string | undefined,
  formId: string
): IFieldAriaProps {
  return {
    ...(error !== undefined
      ? { 'aria-invalid': true as const, 'aria-describedby': `${formId}-${field}-error` }
      : {}),
    ...(spec?.required === true ? { 'aria-required': true as const } : {})
  }
}

/** Builds a human-readable live-region error count summary from an error map. */
export function buildErrorSummary(errors: Readonly<Record<string, string>>): IFormErrorSummary {
  /** Error field names in insertion order. */
  const fields = Object.keys(errors)
  /** Total active validation error count. */
  const count = fields.length
  if (count === 0) return { count: 0, message: '', fields }
  /** Formatted `<field>: <message>` items for screen-reader live regions. */
  const parts: string[] = []
  for (const field of fields) parts.push(`${field}: ${errors[field]}`)
  const noun = count === 1 ? 'error' : 'errors'
  return { count, message: `${count} validation ${noun}: ${parts.join('; ')}`, fields }
}

/** Derives confirm/submit button enablement and `disabledReason` from a form snapshot. */
export function buildSubmitControlState(snapshot: {
  readonly valid: boolean
  readonly submitting: boolean
  readonly errors: Readonly<Record<string, string>>
}): ISubmitControlState {
  if (snapshot.submitting) {
    return { canSubmit: false, disabledReason: 'Submitting form...', 'aria-disabled': true }
  }
  if (!snapshot.valid) {
    const summary = buildErrorSummary(snapshot.errors)
    return {
      canSubmit: false,
      disabledReason: summary.message || 'Form has validation errors',
      'aria-disabled': true
    }
  }
  return { canSubmit: true }
}

/**
 * Moves DOM focus to the first invalid form control inside `rootEl` matching `[name="<field>"]` or
 * `[data-field="<field>"]`, returning the focused field name if found.
 */
export function focusFirstInvalidElement(
  rootEl: ParentNode | null | undefined,
  errors: Readonly<Record<string, string>>
): string | undefined {
  if (rootEl === null || rootEl === undefined) return undefined
  for (const field of Object.keys(errors)) {
    /** Escaped attribute value selector lookup for `field`. */
    const escaped = field.replace(/\\/g, '\\\\').replace(/"/g, '\\"')
    const target = rootEl.querySelector(
      `[name="${escaped}"], [data-field="${escaped}"]`
    ) as HTMLElement | null
    if (target !== null && typeof target.focus === 'function') {
      target.focus()
      return field
    }
  }
  return undefined
}

/** Returns the default empty value for a model field type when `spec.default` is omitted. */
export function fallbackFieldValue(spec: IModelFieldSpec): unknown {
  if (spec.default !== undefined) return spec.default
  if (spec.type === 'boolean') return false
  if (spec.type === 'number') return 0
  if (spec.type === 'array') return []
  if (spec.type === 'object') return {}
  return ''
}

/** Builds initial field values from `config.fields` merged with optional `overrides`. */
export function buildInitialValues<T extends Readonly<Record<string, unknown>>>(
  config: IModelConfig,
  overrides?: Partial<T>
): T {
  const out: Record<string, unknown> = {}
  for (const [name, spec] of Object.entries(config.fields)) {
    out[name] =
      overrides !== undefined && name in overrides ? overrides[name] : fallbackFieldValue(spec)
  }
  if (overrides !== undefined) {
    for (const [name, val] of Object.entries(overrides)) {
      if (!(name in out)) out[name] = val
    }
  }
  return out as T
}

/** True when `value` should be considered empty for `required` checks. */
function isEmptyValue(value: unknown): boolean {
  if (value === undefined || value === null) return true
  if (typeof value === 'string') return value.trim().length === 0
  if (Array.isArray(value)) return value.length === 0
  return false
}

/** Rule message table of `text`'s language; English for a language without its own table. */
function ruleTable(text: IFieldRuleText | undefined): IFormRuleTable {
  return text !== undefined && text.locale.toLowerCase().startsWith('zh')
    ? formRuleText.zh
    : formRuleText.en
}

/** `value` (a label or a message, possibly a message key) as the page shows it in `text`'s language. */
function shownText(text: IFieldRuleText | undefined, value: string): string {
  return text === undefined ? value : text.label(value)
}

/**
 * Validates one field value against its declarative `IModelFieldSpec` rules and optional custom
 * validator. A broken rule without its own `message` is described in the language of `text`, with
 * the label shown through `text.label`; without `text` the message is English with the label as
 * written.
 */
export function validateModelField(
  name: string,
  spec: IModelFieldSpec,
  value: unknown,
  allValues: Readonly<Record<string, unknown>>,
  customValidator?: IFieldValidator,
  text?: IFieldRuleText
): string | undefined {
  /** Rule messages in the form's language. */
  const rules = ruleTable(text)
  /** Label as the page shows it. */
  const label = shownText(text, spec.label ?? name)
  /** Message the field declares for any broken rule, as the page shows it. */
  const declared = spec.message === undefined ? undefined : shownText(text, spec.message)
  if (spec.required === true && isEmptyValue(value)) return declared ?? rules.required(label)
  if (spec.type === 'enum' && typeof value === 'string' && value !== '') {
    /** Listed values. */
    const options = spec.options ?? []
    if (!options.includes(value)) return declared ?? rules.oneOf(label, options)
  }
  if (typeof value === 'string' && value.length > 0) {
    if (spec.minLength !== undefined && value.length < spec.minLength) {
      return declared ?? rules.minLength(label, spec.minLength)
    }
    if (spec.maxLength !== undefined && value.length > spec.maxLength) {
      return declared ?? rules.maxLength(label, spec.maxLength)
    }
    if (spec.pattern !== undefined && !new RegExp(spec.pattern).test(value)) {
      return declared ?? rules.pattern(label)
    }
  }
  if (typeof value === 'number' && !Number.isNaN(value)) {
    if (spec.min !== undefined && value < spec.min) return declared ?? rules.min(label, spec.min)
    if (spec.max !== undefined && value > spec.max) return declared ?? rules.max(label, spec.max)
  }
  if (customValidator !== undefined) return customValidator(value, allValues)
  return undefined
}

/** Runs declarative field rules and optional form-level validator over registered fields. */
export function collectLocalFormErrors<T extends Readonly<Record<string, unknown>>>(
  config: IModelConfig,
  activeValues: T,
  unregistered: ReadonlySet<string>,
  fieldValidators: Readonly<Record<string, IFieldValidator>>,
  formValidator: IFormValidator | undefined,
  schema?: IStandardSchemaV1,
  text?: IFieldRuleText
): Record<string, string> {
  const errors: Record<string, string> = {}
  for (const [name, spec] of Object.entries(config.fields)) {
    if (unregistered.has(name)) continue
    // With a Standard Schema the schema owns field rules; only custom validators run locally.
    const msg =
      schema === undefined
        ? validateModelField(
            name,
            spec,
            activeValues[name],
            activeValues,
            fieldValidators[name],
            text
          )
        : fieldValidators[name]?.(activeValues[name], activeValues)
    if (msg !== undefined) errors[name] = msg
  }
  if (formValidator !== undefined) {
    const extra = formValidator(activeValues)
    if (extra !== undefined) {
      for (const [field, msg] of Object.entries(extra)) {
        if (msg && !(field in errors) && !unregistered.has(field)) errors[field] = msg
      }
    }
  }
  return errors
}

/**
 * Message for one field during live validation. Without a schema the model field spec decides. With
 * a Standard Schema the schema's message for `name` wins (sync schemas only; async ones report on
 * submit).
 */
export function liveFieldMessage(
  schema: IStandardSchemaV1 | undefined,
  name: string,
  spec: IModelFieldSpec,
  values: Readonly<Record<string, unknown>>,
  customValidator?: IFieldValidator,
  text?: IFieldRuleText
): string | undefined {
  if (schema === undefined)
    return validateModelField(name, spec, values[name], values, customValidator, text)
  /** Custom validator result, checked before the schema. */
  const custom = customValidator?.(values[name], values)
  if (custom !== undefined) return custom
  /** Whole-record schema outcome; only this field's message is used. */
  const outcome = validateStandardSchema(schema, values)
  return outcome instanceof Promise ? undefined : outcome.errors[name]
}

/** Parses a raw string input using an optional custom parser or the field schema's primitive type. */
export function parseRawFieldInput(
  raw: string,
  spec: IModelFieldSpec | undefined,
  parser: IFieldParser | undefined
): unknown {
  if (parser !== undefined) return parser(raw)
  if (spec?.type === 'number') {
    const num = raw.trim() === '' ? Number.NaN : Number(raw)
    return Number.isNaN(num) ? raw : num
  }
  if (spec?.type === 'boolean') return raw === 'true'
  return raw
}
