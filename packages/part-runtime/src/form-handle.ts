/**
 * Engine-neutral form handle contracts (`framework/core/form-handle.ts`). Every form engine
 * (built-in `FormRuntime`, `form-rhf`, `form-mini`) adapts its native field and form state to these
 * shapes so page metadata (`node.field`, `{ $field }`, `{ $form }`, `{ submitForm: true }`) binds
 * the same way whichever engine a `node.form` selects.
 */

/** Uniform per-field state and handlers exposed to a metadata `field` node. */
export type IFormFieldHandle<V = unknown> = {
  /** Model field name. */
  readonly name: string
  /** Typed field value (arrays, numbers, booleans stay typed). */
  readonly value: V
  /** Display string produced by the field formatter, used by text controls. */
  readonly displayValue: string
  /** Current validation message, or `undefined` while valid. */
  readonly error: string | undefined
  /** True while the field has a validation error. */
  readonly invalid: boolean
  /** DOM id of the control element (`<formId>-<name>`), the target of a label's `htmlFor`. */
  readonly controlId: string
  /** DOM id of the error message element referenced by `aria-describedby`. */
  readonly errorId: string
  /** `true` while invalid, otherwise `undefined` so the attribute is omitted. */
  readonly ariaInvalid: true | undefined
  /** Error element id while invalid, otherwise `undefined`. */
  readonly ariaDescribedBy: string | undefined
  /** `true` for required model fields, otherwise `undefined`. */
  readonly ariaRequired: true | undefined
  /** Writes a typed value (select, checkbox, multi-value controls). */
  readonly onValueChange: (value: V) => void
  /** Parses and writes a raw string from a text control. */
  readonly onInputChange: (raw: string) => void
  /** Marks the field touched. */
  readonly onBlur: () => void
}

/** Uniform form-level state exposed through `{ $form: '<key>' }` bindings. */
export type IFormStateHandle = {
  /** True when the confirm button may submit. */
  readonly canSubmit: boolean
  /** `true` while the confirm button must be announced as disabled, else `undefined`. */
  readonly submitBlocked: true | undefined
  /** True while a submit is running. */
  readonly submitting: boolean
  /** True when any field differs from its default. */
  readonly dirty: boolean
  /** Number of current validation errors. */
  readonly errorCount: number
  /** Screen-reader announcement listing the current errors (empty when valid). */
  readonly announcement: string
  /** Short reason the confirm button is blocked, or a ready hint. */
  readonly statusText: string
}

/** Result of a `{ submitForm: true }` event step. */
export type IFormSubmitOutcome =
  | { readonly ok: true; readonly values: Readonly<Record<string, unknown>> }
  | { readonly ok: false; readonly errorCount: number }

/**
 * Result of a `{ validateForm: [...] }` event step: `ok` when every listed field is valid, else the
 * number of listed fields that show an error. `then` + `when: { $result: 'ok' }` gates the next
 * step on it, e.g. a wizard's "Next".
 */
export type IFormValidateOutcome =
  | { readonly ok: true }
  | { readonly ok: false; readonly errorCount: number }

/** Keys of `IFormStateHandle` readable through `{ $form: '<key>' }`; bounded by the type above. */
export const FORM_STATE_KEYS: ReadonlySet<string> = new Set([
  'canSubmit',
  'submitBlocked',
  'submitting',
  'dirty',
  'errorCount',
  'announcement',
  'statusText'
])

/** Builds the DOM id of a field control inside the form whose root node id is `formId`. */
export function fieldControlId(formId: string, name: string): string {
  return `${formId}-${name}`
}

/** Builds the status text shown next to the confirm button. */
export function formStatusText(canSubmit: boolean, errorCount: number, dirty: boolean): string {
  if (errorCount > 0) return `${errorCount} field${errorCount === 1 ? '' : 's'} need attention`
  if (!canSubmit) return 'Submitting…'
  return dirty ? 'Ready to submit' : 'Fill required fields to submit'
}

/** Options of a programmatic field write (`{ setField }` event step). */
export type IFormSetFieldOptions = {
  /**
   * Skip the write when the user has edited the field: its value differs both from its default and
   * from the value the last programmatic write left there.
   */
  readonly onlyIfPristine?: boolean
}
