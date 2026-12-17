/**
 * Zero-dependency `MiniFormEngine` class (`plugins/form-mini/engine.ts`): Pure duck-typed Standard
 * Schema v1 (`'~standard'`) validation + per-field subscriber map (1-field re-render isolation in a
 * 200-field form), discriminated-union branch unregistering, dependent re-validation, ARIA linkage,
 * and `beforeunload` dirty guard.
 */
import {
  buildMiniErrorSummary,
  buildMiniFieldAria,
  collectMiniInactiveBranches,
  createFormMiniError,
  focusMiniDomField,
  FormMiniErrorCode,
  isMiniStandardSchema,
  miniErrorElementId,
  MiniLeavePromptGuard,
  stripMiniInactiveBranches,
  validateMiniStandardSchema,
  type IMiniErrorSummary,
  type IMiniFieldAria,
  type IMiniStandardSchema
} from './helpers.ts'
import type { IFormSetFieldOptions } from '@migaia/part-runtime'
import type {
  IMiniFieldFormatter,
  IMiniFieldParser,
  IMiniFieldSnapshot,
  IMiniForm,
  IMiniFormOptions,
  IMiniFormSnapshot,
  IMiniSubmitResult
} from './types.ts'

/** Registers `listener` in a listener set and returns a single-level unsubscribe callback. */
function addSetListener(set: Set<() => void>, listener: () => void): () => void {
  set.add(listener)
  return () => {
    set.delete(listener)
  }
}

/**
 * Computes which field keys changed errors between `prev` and `next` (optionally scoped to
 * `fields`).
 */
function mergeValidationErrors(
  prev: Readonly<Record<string, string>>,
  incoming: Readonly<Record<string, string>>,
  fields?: readonly string[]
): { readonly nextErrors: Readonly<Record<string, string>>; readonly changed: readonly string[] } {
  /** Field keys whose error value changed. */
  const changed: string[] = []
  if (fields === undefined) {
    const allKeys = new Set<string>([...Object.keys(prev), ...Object.keys(incoming)])
    for (const key of allKeys) {
      if (prev[key] !== incoming[key]) changed.push(key)
    }
    return { nextErrors: incoming, changed }
  }
  /** Merged copy updating only the requested `fields`. */
  const merged: Record<string, string> = { ...prev }
  for (const field of fields) {
    const nextMsg = incoming[field]
    if (nextMsg === undefined) {
      if (field in merged) {
        delete merged[field]
        changed.push(field)
      }
    } else if (merged[field] !== nextMsg) {
      merged[field] = nextMsg
      changed.push(field)
    }
  }
  return { nextErrors: merged, changed }
}

/** Zero-dependency per-field-isolated form engine using `#` private fields. */
class MiniFormEngine<T extends Readonly<Record<string, unknown>>> implements IMiniForm<T> {
  /** Stable form id prefix for ARIA error element linkage. */
  readonly formId: string
  /** Optional duck-typed Standard Schema v1 validator. */
  readonly #schema:
    | IMiniStandardSchema<T>
    | IMiniStandardSchema<Record<string, unknown>>
    | undefined
  /** Optional discriminator field name for discriminated-union forms. */
  readonly #discriminator: (keyof T & string) | undefined
  /** Optional branch field map keyed by discriminator value. */
  readonly #branchFields: Readonly<Record<string, readonly string[]>> | undefined
  /** Optional dependent field trigger map. */
  readonly #dependencies: Readonly<Record<string, readonly string[]>>
  /** Set of required field names for `aria-required`. */
  readonly #requiredFields: ReadonlySet<string>
  /** Optional display formatters keyed by field name. */
  readonly #formatters: Readonly<Record<string, IMiniFieldFormatter>>
  /** Optional input parsers keyed by field name. */
  readonly #parsers: Readonly<Record<string, IMiniFieldParser>>
  /** Whether `canSubmit` requires the form to be dirty. */
  readonly #requireDirtyToSubmit: boolean
  /** Default valid-submit handler. */
  readonly #onSubmit: ((values: T) => void | Promise<void>) | undefined
  /** Default invalid-submit callback. */
  readonly #onInvalid:
    | ((errors: Readonly<Record<string, string>>, summary: IMiniErrorSummary) => void)
    | undefined
  /** Baseline initial values used for dirty tracking and `reset()`. */
  #initial: T
  /** Current form values object. */
  #values: T
  /** Current per-field validation error map. */
  #errors: Readonly<Record<string, string>> = {}
  /** Set of fields modified relative to `#initial` for O(1) dirty count tracking. */
  readonly #dirtyFields = new Set<string>()
  /** Set of touched field names. */
  readonly #touchedFields = new Set<string>()
  /**
   * Value each field holds after its last programmatic write (`setFieldValue`). A field still
   * holding it was not edited by the user since, so `onlyIfPristine` writes may replace it.
   */
  readonly #filled = new Map<string, unknown>()
  /** Cached per-field snapshots so `useSyncExternalStore` keeps stable object identity. */
  readonly #fieldSnapshots = new Map<string, IMiniFieldSnapshot<unknown>>()
  /** Per-field subscriber map guaranteeing 1-field re-render isolation. */
  readonly #fieldListeners = new Map<string, Set<() => void>>()
  /** Form-level subscribers notified only when form status flags/errors change. */
  readonly #formListeners = new Set<() => void>()
  /** Active submission in-flight flag. */
  #submitting = false
  /** Whether a submit attempt has occurred. */
  #submitted = false
  /** Cached immutable form-level snapshot for `useSyncExternalStore`. */
  #formSnapshot: IMiniFormSnapshot
  /** Browser `beforeunload` guard synced with dirty state. */
  readonly #leaveGuard = new MiniLeavePromptGuard()

  /** Stable form-level subscribe callback compatible with `useSyncExternalStore`. */
  readonly subscribeForm: (listener: () => void) => () => void = (listener) =>
    addSetListener(this.#formListeners, listener)

  /** Constructs a new `MiniFormEngine`, validating any supplied Standard Schema upfront. */
  constructor(options: IMiniFormOptions<T>) {
    if (options.schema !== undefined && !isMiniStandardSchema(options.schema)) {
      throw createFormMiniError(
        FormMiniErrorCode.INVALID_SCHEMA,
        'form-mini requires a Standard Schema v1 schema exposing "~standard.validate"'
      )
    }
    this.formId = options.formId ?? 'mini-form'
    this.#schema = options.schema
    this.#discriminator = options.discriminator
    this.#branchFields = options.branchFields
    this.#dependencies = options.dependencies ?? {}
    this.#requiredFields = new Set(options.requiredFields ?? [])
    this.#formatters = options.formatters ?? {}
    this.#parsers = options.parsers ?? {}
    this.#requireDirtyToSubmit = options.requireDirtyToSubmit === true
    this.#onSubmit = options.onSubmit
    this.#onInvalid = options.onInvalid
    this.#initial = { ...options.defaultValues }
    this.#values = { ...options.defaultValues }
    this.#formSnapshot = this.#buildFormSnapshot()
  }

  /** Returns current form values (with inactive branch fields stripped when configured). */
  getValues(): T {
    return stripMiniInactiveBranches(this.#values, this.#discriminator, this.#branchFields)
  }

  /** Reads one field's current typed value. */
  getFieldValue<K extends keyof T & string>(field: K): T[K] {
    return this.#values[field]
  }

  /** Returns the cached immutable snapshot for `field` (building it lazily on first access). */
  getFieldSnapshot<K extends keyof T & string>(field: K): IMiniFieldSnapshot<T[K]> {
    /** Existing cached snapshot for `field`. */
    const cached = this.#fieldSnapshots.get(field)
    if (cached !== undefined) return cached as IMiniFieldSnapshot<T[K]>
    /** Newly constructed field snapshot. */
    const built = this.#createFieldSnapshot(field)
    this.#fieldSnapshots.set(field, built)
    return built as IMiniFieldSnapshot<T[K]>
  }

  /** Returns the cached immutable form-level status snapshot. */
  getFormSnapshot(): IMiniFormSnapshot {
    return this.#formSnapshot
  }

  /**
   * Sets one field value, notifies ONLY that field's listeners, and triggers dependent validations
   * if any.
   */
  setValue<K extends keyof T & string>(field: K, value: T[K]): void {
    /** Previous value of `field`. */
    const prevValue = this.#values[field]
    /** Previous form-level dirty flag. */
    const wasDirty = this.#dirtyFields.size > 0
    if (Object.is(prevValue, value) && this.#touchedFields.has(field)) return
    this.#values = { ...this.#values, [field]: value }
    this.#touchedFields.add(field)
    if (Object.is(value, this.#initial[field])) this.#dirtyFields.delete(field)
    else this.#dirtyFields.add(field)
    this.#refreshField(field)
    /** Updated form-level dirty flag. */
    const isDirty = this.#dirtyFields.size > 0
    this.#leaveGuard.setDirty(isDirty)
    if (wasDirty !== isDirty) this.#refreshFormSnapshot()
    /** Dependent fields requiring re-validation after `field` changes. */
    const deps = this.#dependencies[field]
    if (deps !== undefined && deps.length > 0) {
      void this.validate(deps)
    } else if (field in this.#errors || this.#submitted) {
      void this.validate([field])
    }
  }

  /**
   * True when the user has not edited `field`: it is not dirty against its default, or it still
   * holds the value the last `setFieldValue` left there.
   */
  isFieldPristine(field: string): boolean {
    if (!this.#dirtyFields.has(field)) return true
    return this.#filled.has(field) && Object.is(this.#values[field], this.#filled.get(field))
  }

  /**
   * Programmatic write of one field (`setField` step), validated like a user edit. With
   * `onlyIfPristine` it does nothing once the user edited the field; returns whether it wrote.
   */
  setFieldValue(field: string, value: unknown, options?: IFormSetFieldOptions): boolean {
    if (options?.onlyIfPristine === true && !this.isFieldPristine(field)) return false
    this.#filled.set(field, value)
    this.setValue(field as keyof T & string, value as T[keyof T & string])
    return true
  }

  /** Parses raw input text via registered parser and writes the result with `setValue`. */
  setInputValue<K extends keyof T & string>(field: K, raw: string): void {
    /** Optional parser registered for `field`. */
    const parser = this.#parsers[field]
    /** Parsed typed field value. */
    const parsed = parser !== undefined ? parser(raw) : raw
    this.setValue(field, parsed as T[K])
  }

  /** Marks a field as touched (typically on blur) and notifies only that field. */
  setTouched(field: string): void {
    if (this.#touchedFields.has(field)) return
    this.#touchedFields.add(field)
    this.#refreshField(field)
  }

  /** Removes `fields` from values, errors, touched, and dirty sets in O(k). */
  unregister(fields: readonly string[]): void {
    if (fields.length === 0) return
    /** Mutable shallow copy of values with removed fields omitted. */
    const nextValues: Record<string, unknown> = { ...this.#values }
    /** Mutable shallow copy of errors with removed fields omitted. */
    const nextErrors: Record<string, string> = { ...this.#errors }
    /** Tracks whether error map changed. */
    let errorsChanged = false
    for (const field of fields) {
      delete nextValues[field]
      if (field in nextErrors) {
        delete nextErrors[field]
        errorsChanged = true
      }
      this.#dirtyFields.delete(field)
      this.#touchedFields.delete(field)
    }
    this.#values = nextValues as T
    if (errorsChanged) this.#errors = nextErrors
    this.#leaveGuard.setDirty(this.#dirtyFields.size > 0)
    for (const field of fields) this.#refreshField(field)
    this.#refreshFormSnapshot()
  }

  /**
   * Switches discriminated-union branch: unregisters inactive branch fields and updates
   * discriminator.
   */
  switchBranch(nextBranch: string): readonly string[] {
    if (this.#discriminator === undefined) {
      throw createFormMiniError(
        FormMiniErrorCode.DISCRIMINATOR_MISSING,
        'switchBranch requires a configured discriminator field'
      )
    }
    /** Inactive fields belonging strictly to other branches. */
    const inactive = this.#branchFields
      ? collectMiniInactiveBranches(this.#branchFields, nextBranch)
      : []
    if (inactive.length > 0) this.unregister(inactive)
    this.setValue(this.#discriminator, nextBranch as T[keyof T & string])
    return inactive
  }

  /** Validates all fields (or updates errors scoped to `fields`) via Standard Schema v1. */
  async validate(fields?: readonly string[]): Promise<Readonly<Record<string, string>>> {
    if (this.#schema === undefined) return {}
    /** Standard Schema v1 validation outcome against branch-stripped values. */
    const outcome = await validateMiniStandardSchema(this.#schema, this.getValues())
    const { nextErrors, changed } = mergeValidationErrors(this.#errors, outcome.errors, fields)
    this.#errors = nextErrors
    for (const key of changed) this.#refreshField(key)
    if (changed.length > 0) this.#refreshFormSnapshot()
    return nextErrors
  }

  /** Validates, focuses first invalid on failure, or invokes `onValid` with branch-stripped values. */
  async submit(
    onValid?: (values: T) => void | Promise<void>,
    rootEl?: Element | null
  ): Promise<IMiniSubmitResult<T>> {
    this.#submitted = true
    /** Clean payload stripped of inactive branch fields. */
    const stripped = this.getValues()
    if (this.#schema !== undefined) {
      const outcome = await validateMiniStandardSchema(this.#schema, stripped)
      const { nextErrors, changed } = mergeValidationErrors(this.#errors, outcome.errors)
      this.#errors = nextErrors
      for (const key of changed) this.#refreshField(key)
      if (!outcome.ok) {
        this.#refreshFormSnapshot()
        const summary = buildMiniErrorSummary(outcome.errors)
        if (summary.firstField !== undefined)
          focusMiniDomField(rootEl, this.formId, summary.firstField)
        this.#onInvalid?.(outcome.errors, summary)
        return { ok: false, errors: outcome.errors, summary }
      }
    }
    /** Final values stripped of inactive branches ready for submission. */
    const finalValues = stripMiniInactiveBranches(stripped, this.#discriminator, this.#branchFields)
    /** Active submit callback. */
    const runner = onValid ?? this.#onSubmit
    this.#submitting = true
    this.#refreshFormSnapshot()
    try {
      if (runner !== undefined) await runner(finalValues)
      this.#initial = { ...finalValues }
      this.#dirtyFields.clear()
      this.#leaveGuard.setDirty(false)
      this.#submitting = false
      for (const key of this.#fieldSnapshots.keys()) this.#refreshField(key)
      this.#refreshFormSnapshot()
      return { ok: true, values: finalValues }
    } catch (error) {
      this.#submitting = false
      this.#refreshFormSnapshot()
      throw createFormMiniError(
        FormMiniErrorCode.SUBMIT_FAILED,
        `form submission failed: ${error instanceof Error ? error.message : String(error)}`,
        error
      )
    }
  }

  /** Resets values, errors, dirty flags, and touched flags back to baseline (or `nextInitial`). */
  reset(nextInitial?: Partial<T>): void {
    if (nextInitial !== undefined) this.#initial = { ...this.#initial, ...nextInitial }
    /** All keys whose snapshots should refresh after reset. */
    const affected = new Set<string>([
      ...Object.keys(this.#values),
      ...Object.keys(this.#initial),
      ...this.#fieldSnapshots.keys()
    ])
    this.#values = { ...this.#initial }
    this.#errors = {}
    this.#dirtyFields.clear()
    this.#touchedFields.clear()
    this.#submitting = false
    this.#submitted = false
    this.#filled.clear()
    this.#leaveGuard.setDirty(false)
    for (const key of affected) this.#refreshField(key)
    this.#refreshFormSnapshot()
  }

  /** Returns ARIA attributes (`aria-invalid`, `aria-describedby`, `aria-required`) for `field`. */
  getFieldAria(
    field: string,
    opts?: { readonly required?: boolean; readonly describedBy?: string }
  ): IMiniFieldAria {
    return buildMiniFieldAria(
      this.formId,
      field,
      field in this.#errors,
      opts?.required ?? this.#requiredFields.has(field),
      opts?.describedBy
    )
  }

  /** Returns the current live-region error summary. */
  getErrorSummary(): IMiniErrorSummary {
    return buildMiniErrorSummary(this.#errors)
  }

  /** Attaches the browser `beforeunload` dirty prompt and returns a cleanup callback. */
  attachLeavePrompt(message?: string): () => void {
    this.#leaveGuard.setDirty(this.#dirtyFields.size > 0)
    this.#leaveGuard.attach(message)
    return () => {
      this.#leaveGuard.detach()
    }
  }

  /** Subscribes a listener strictly to changes affecting `field` (1-field isolation). */
  subscribeField(field: string, listener: () => void): () => void {
    /** Listener set dedicated to `field`. */
    let set = this.#fieldListeners.get(field)
    if (set === undefined) {
      set = new Set<() => void>()
      this.#fieldListeners.set(field, set)
    }
    return addSetListener(set, listener)
  }

  /** Builds a fresh immutable snapshot object for one field. */
  #createFieldSnapshot(field: string): IMiniFieldSnapshot<unknown> {
    /** Current field value. */
    const value = this.#values[field]
    /** Optional formatter for `field`. */
    const formatter = this.#formatters[field]
    /** Display string for controlled inputs. */
    const displayValue =
      formatter !== undefined ? formatter(value) : value == null ? '' : String(value)
    /** Current error message if invalid. */
    const error = this.#errors[field]
    /** Whether `field` currently has a validation error. */
    const invalid = error !== undefined
    return {
      name: field,
      value,
      displayValue,
      ...(error !== undefined ? { error } : {}),
      invalid,
      dirty: this.#dirtyFields.has(field),
      touched: this.#touchedFields.has(field),
      errorId: miniErrorElementId(this.formId, field),
      aria: this.getFieldAria(field)
    }
  }

  /** Recomputes cached snapshot for `field` and notifies ONLY `field`'s listeners. */
  #refreshField(field: string): void {
    this.#fieldSnapshots.set(field, this.#createFieldSnapshot(field))
    /** Listeners subscribed exclusively to `field`. */
    const listeners = this.#fieldListeners.get(field)
    if (listeners !== undefined) {
      for (const listener of listeners) listener()
    }
  }

  /** Builds an immutable form-level status snapshot. */
  #buildFormSnapshot(): IMiniFormSnapshot {
    /** Structured live-region error summary. */
    const errorSummary = buildMiniErrorSummary(this.#errors)
    /** Current dirty flag. */
    const dirty = this.#dirtyFields.size > 0
    /** Current valid flag. */
    const valid = errorSummary.count === 0
    /** Reason disabling submission, or `undefined` when submittable. */
    let disabledReason: string | undefined
    if (this.#submitting) disabledReason = 'Submitting form'
    else if (!valid) disabledReason = `${errorSummary.count} validation error(s) remaining`
    else if (this.#requireDirtyToSubmit && !dirty) disabledReason = 'No unsaved changes'
    /** True when the form can currently be submitted. */
    const canSubmit = disabledReason === undefined
    return {
      dirty,
      valid,
      submitting: this.#submitting,
      submitted: this.#submitted,
      canSubmit,
      ...(disabledReason !== undefined ? { disabledReason } : {}),
      ariaDisabled: !canSubmit,
      errorCount: errorSummary.count,
      errorSummary,
      errors: this.#errors
    }
  }

  /** Recomputes `#formSnapshot` and notifies form-level listeners. */
  #refreshFormSnapshot(): void {
    this.#formSnapshot = this.#buildFormSnapshot()
    for (const listener of this.#formListeners) listener()
  }
}

/** Creates a standalone zero-dependency mini form engine instance. */
export function createMiniForm<
  T extends Readonly<Record<string, unknown>> = Record<string, unknown>
>(options: IMiniFormOptions<T>): IMiniForm<T> {
  return new MiniFormEngine<T>(options)
}
