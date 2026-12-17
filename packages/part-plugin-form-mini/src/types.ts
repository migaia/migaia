/**
 * Public TypeScript contracts for `plugins/form-mini/` (`createMiniForm`, `useMiniForm`,
 * `useMiniFormField`, `useMiniFormState`).
 */
import type { IFormSetFieldOptions } from '@migaia/part-runtime'
import type { IMiniErrorSummary, IMiniFieldAria, IMiniStandardSchema } from './helpers.ts'

/** Formats a typed field value into an input display string. */
export type IMiniFieldFormatter = (value: unknown) => string

/** Parses a raw input string back into a typed field value. */
export type IMiniFieldParser = (raw: string) => unknown

/** Configuration passed to `createMiniForm` and `useMiniForm`. */
export type IMiniFormOptions<
  T extends Readonly<Record<string, unknown>> = Record<string, unknown>
> = {
  /** Duck-typed Standard Schema v1 validator (Zod v4, Valibot v1, ArkType, etc.). */
  readonly schema?: IMiniStandardSchema<T> | IMiniStandardSchema<Record<string, unknown>>
  /** Initial default values snapshot. */
  readonly defaultValues: T
  /** Discriminator field name for discriminated-union branch switching. */
  readonly discriminator?: keyof T & string
  /** Map from discriminator branch value -> branch-specific field names. */
  readonly branchFields?: Readonly<Record<string, readonly string[]>>
  /** Map from field name -> dependent fields re-validated when it changes. */
  readonly dependencies?: Readonly<Record<string, readonly string[]>>
  /** Field names marked `aria-required="true"`. */
  readonly requiredFields?: readonly string[]
  /** Enables a browser `beforeunload` leave prompt while dirty. */
  readonly leavePrompt?: boolean | string
  /** Optional display formatters keyed by field name. */
  readonly formatters?: Readonly<Record<string, IMiniFieldFormatter>>
  /** Optional input parsers keyed by field name. */
  readonly parsers?: Readonly<Record<string, IMiniFieldParser>>
  /** When true, `canSubmit` requires at least one dirty field. */
  readonly requireDirtyToSubmit?: boolean
  /** Optional deterministic form id prefix for ARIA error element ids. */
  readonly formId?: string
  /** Default valid-submit handler. */
  readonly onSubmit?: (values: T) => void | Promise<void>
  /** Default invalid-submit callback receiving error map and live-region summary. */
  readonly onInvalid?: (
    errors: Readonly<Record<string, string>>,
    summary: IMiniErrorSummary
  ) => void
}

/** Isolated per-field snapshot read by `useMiniFormField`. */
export type IMiniFieldSnapshot<TValue = unknown> = {
  readonly name: string
  readonly value: TValue
  readonly displayValue: string
  readonly error?: string
  readonly invalid: boolean
  readonly dirty: boolean
  readonly touched: boolean
  readonly errorId: string
  readonly aria: IMiniFieldAria
}

/** Form-level status snapshot read by confirm buttons and live-region error banners. */
export type IMiniFormSnapshot = {
  readonly dirty: boolean
  readonly valid: boolean
  readonly submitting: boolean
  readonly submitted: boolean
  readonly canSubmit: boolean
  readonly disabledReason?: string
  readonly ariaDisabled: boolean
  readonly errorCount: number
  readonly errorSummary: IMiniErrorSummary
  readonly errors: Readonly<Record<string, string>>
}

/** Outcome returned by `IMiniForm.submit()`. */
export type IMiniSubmitResult<T extends Readonly<Record<string, unknown>>> =
  | { readonly ok: true; readonly values: T }
  | {
      readonly ok: false
      readonly errors: Readonly<Record<string, string>>
      readonly summary: IMiniErrorSummary
    }

/** Public contract of a zero-dependency mini form controller. */
export type IMiniForm<T extends Readonly<Record<string, unknown>> = Record<string, unknown>> = {
  readonly formId: string
  getValues(): T
  getFieldValue<K extends keyof T & string>(field: K): T[K]
  getFieldSnapshot<K extends keyof T & string>(field: K): IMiniFieldSnapshot<T[K]>
  getFormSnapshot(): IMiniFormSnapshot
  setValue<K extends keyof T & string>(field: K, value: T[K]): void
  setInputValue<K extends keyof T & string>(field: K, raw: string): void
  setTouched(field: string): void
  isFieldPristine(field: string): boolean
  setFieldValue(field: string, value: unknown, options?: IFormSetFieldOptions): boolean
  unregister(fields: readonly string[]): void
  switchBranch(nextBranch: string): readonly string[]
  validate(fields?: readonly string[]): Promise<Readonly<Record<string, string>>>
  submit(
    onValid?: (values: T) => void | Promise<void>,
    rootEl?: Element | null
  ): Promise<IMiniSubmitResult<T>>
  reset(nextInitial?: Partial<T>): void
  getFieldAria(
    field: string,
    opts?: { readonly required?: boolean; readonly describedBy?: string }
  ): IMiniFieldAria
  getErrorSummary(): IMiniErrorSummary
  attachLeavePrompt(message?: string): () => void
  subscribeField(field: string, listener: () => void): () => void
  readonly subscribeForm: (listener: () => void) => () => void
}

/** Hook return value exposed by `useMiniFormField`. */
export type IMiniFieldHandle<TValue = unknown> = IMiniFieldSnapshot<TValue> & {
  readonly onChange: (value: TValue) => void
  readonly onInputChange: (raw: string) => void
  readonly onBlur: () => void
}
