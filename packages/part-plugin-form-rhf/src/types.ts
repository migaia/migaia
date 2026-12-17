/**
 * Public TypeScript contracts for `plugins/form-rhf/` (`useRhfFormController`, `useRhfField`,
 * `useRhfWatch`, `useRhfSubmitState`).
 */
import type {
  IFieldValidator,
  IFormSetFieldOptions,
  IFormValidateOutcome,
  IFormValidator,
  IModelConfig,
  IStandardSchemaV1
} from '@migaia/part-runtime'
import type { I18nRuntime } from '@migaia/part-runtime/shell'
import type {
  Control,
  DefaultValues,
  FieldErrors,
  FieldPath,
  FieldValues,
  UseFormProps,
  UseFormReturn
} from 'react-hook-form'
import type {
  IRhfErrorSummary,
  IRhfFieldAria,
  IRhfFieldFormatter,
  IRhfFieldParser,
  IRhfSubmitLinkage
} from './helpers.ts'

/** Configuration passed to `useRhfFormController`. */
export type IRhfFormControllerOptions<T extends FieldValues = Record<string, unknown>> = {
  /** Standard Schema v1 instance (Zod v4, Valibot v1, ArkType, etc.). */
  readonly schema?: IStandardSchemaV1 | IStandardSchemaV1
  /**
   * Model whose declarative field rules (required, length, pattern, range, enum options) the
   * resolver enforces like the built-in engine; with `schema` the schema owns the field rules and
   * only the validator exports run besides it.
   */
  readonly model?: IModelConfig
  /** Field `validator` exports of the model, keyed by field name. */
  readonly fieldValidators?: Readonly<Record<string, IFieldValidator>>
  /** Form-level `validate` export of the model. */
  readonly formValidator?: IFormValidator
  /** App i18n runtime; rule messages and message keys then follow the page language. */
  readonly i18n?: I18nRuntime
  /** Initial default values forwarded to `useForm`. */
  readonly defaultValues?: DefaultValues<T>
  /** Discriminator field name for discriminated-union branch switching. */
  readonly discriminator?: FieldPath<T>
  /** Map from discriminator value -> branch-specific field names. */
  readonly branchFields?: Readonly<Record<string, readonly string[]>>
  /** Map from trigger field name -> dependent field names re-validated on change. */
  readonly dependencies?: Readonly<Record<string, readonly string[]>>
  /** Field names marked `aria-required="true"`. */
  readonly requiredFields?: readonly string[]
  /** Enables a browser `beforeunload` leave prompt while dirty (boolean or custom message). */
  readonly leavePrompt?: boolean | string
  /** Optional display formatters keyed by field name. */
  readonly formatters?: Readonly<Record<string, IRhfFieldFormatter>>
  /** Optional raw input parsers keyed by field name. */
  readonly parsers?: Readonly<Record<string, IRhfFieldParser>>
  /** When true, `canSubmit` requires at least one dirty field. */
  readonly requireDirtyToSubmit?: boolean
  /** Drop a field value when its control unmounts (metadata `field` nodes hidden by `when`). */
  readonly shouldUnregister?: boolean
  /** Validation mode forwarded to RHF `useForm` (defaults to `'onSubmit'`). */
  readonly mode?: UseFormProps<T>['mode']
  /** Optional stable form id prefix for ARIA `aria-describedby` error elements. */
  readonly formId?: string
  /** Default valid-submit handler. */
  readonly onSubmit?: (values: T) => void | Promise<void>
  /** Default invalid-submit callback receiving raw RHF errors and live-region summary. */
  readonly onInvalid?: (errors: FieldErrors<T>, summary: IRhfErrorSummary) => void
}

/** Result returned by `IRhfFormController.submit()`. */
export type IRhfSubmitResult<T extends FieldValues> =
  | { readonly ok: true; readonly values: T }
  | { readonly ok: false; readonly errors: FieldErrors<T>; readonly summary: IRhfErrorSummary }

/** Uniform controller facade returned by `useRhfFormController`. */
export type IRhfFormController<T extends FieldValues = Record<string, unknown>> = {
  readonly formId: string
  readonly control: Control<T>
  readonly form: UseFormReturn<T>
  readonly register: UseFormReturn<T>['register']
  readonly unregister: UseFormReturn<T>['unregister']
  readonly trigger: UseFormReturn<T>['trigger']
  readonly setValue: UseFormReturn<T>['setValue']
  readonly getValues: UseFormReturn<T>['getValues']
  readonly reset: UseFormReturn<T>['reset']
  /** Model defaults the form was created with; a partial reset keeps them for fields it omits. */
  readonly defaultValues: DefaultValues<T> | undefined
  readonly setFocus: UseFormReturn<T>['setFocus']
  readonly watch: UseFormReturn<T>['watch']
  readonly valid: boolean
  readonly submitting: boolean
  readonly dirty: boolean
  readonly canSubmit: boolean
  readonly disabledReason?: string
  readonly switchBranch: (nextBranch: string) => readonly string[]
  readonly triggerDeps: (fieldName: string) => Promise<boolean>
  readonly formatValue: (fieldName: string, value: unknown) => string
  readonly parseInput: (fieldName: string, raw: string) => unknown
  readonly getFieldAria: (
    fieldName: string,
    opts?: { readonly required?: boolean; readonly describedBy?: string }
  ) => IRhfFieldAria
  readonly getErrorSummary: () => IRhfErrorSummary
  readonly getSubmitLinkage: () => IRhfSubmitLinkage
  readonly submit: (
    onValid?: (values: T) => void | Promise<void>,
    onInvalid?: (errors: FieldErrors<T>, summary: IRhfErrorSummary) => void,
    rootEl?: Element | null
  ) => Promise<IRhfSubmitResult<T>>
  /**
   * Validates only `names` (`validateForm` step) through `trigger`, focusing the first invalid one
   * (RHF ref focus, then a DOM lookup inside `rootEl`).
   */
  readonly validateFields: (
    names: readonly string[],
    rootEl?: Element | null
  ) => Promise<IFormValidateOutcome>
  /**
   * Programmatic write of one field (`setField` step); with `onlyIfPristine` it skips a field the
   * user edited. Returns whether it wrote.
   */
  readonly setFieldValue: (name: string, value: unknown, options?: IFormSetFieldOptions) => boolean
}

/** Isolated per-field state and handlers returned by `useRhfField`. */
export type IRhfFieldState<TValue = unknown> = {
  readonly name: string
  readonly value: TValue
  readonly displayValue: string
  readonly onChange: (value: TValue) => void
  readonly onInputChange: (raw: string) => void
  readonly onBlur: () => void
  readonly ref: (instance: unknown) => void
  readonly error?: string
  readonly invalid: boolean
  readonly isDirty: boolean
  readonly isTouched: boolean
  readonly errorId: string
  readonly aria: IRhfFieldAria
}

/** Optional per-call overrides passed to `useRhfField`. */
export type IRhfFieldOptions<TValue = unknown> = {
  readonly defaultValue?: TValue
  readonly required?: boolean
  readonly describedBy?: string
  readonly format?: IRhfFieldFormatter
  readonly parse?: IRhfFieldParser
  readonly dependencies?: readonly string[]
}

/** Isolated submit-button linkage and live-region error summary returned by `useRhfSubmitState`. */
export type IRhfSubmitState = IRhfSubmitLinkage & {
  readonly errorCount: number
  readonly errorSummary: IRhfErrorSummary
  readonly errors: Readonly<Record<string, unknown>>
}
