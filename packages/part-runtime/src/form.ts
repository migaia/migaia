/**
 * Model-backed form runtime (`framework/core/form.ts`): Evaluates `defineModel` field rules,
 * optional Standard Schema v1 (`~standard`), `format`/`parse`, isolated per-field subscriptions
 * (`subscribeField`), dependent field re-validation, `when`/discriminated-union branch field
 * registration & unregistration, ARIA helpers, and leave prompts.
 */
import type { IModelConfig } from './types.ts'
import { CoreErrorCode, createCoreError } from './error-code.ts'
import {
  buildErrorSummary,
  buildFieldAria,
  buildInitialValues,
  buildSubmitControlState,
  collectLocalFormErrors,
  fallbackFieldValue,
  focusFirstInvalidElement,
  isStandardSchema,
  parseRawFieldInput,
  liveFieldMessage,
  validateStandardSchema,
  type IFieldAriaProps,
  type IFieldFormatter,
  type IFieldParser,
  type IFieldRuleText,
  type IFieldValidator,
  type IFormErrorSummary,
  type IFormFieldSnapshot,
  type IFormRuntimeOptions,
  type IFormSnapshot,
  type IFormValidator,
  type IStandardSchemaV1,
  type ISubmitControlState
} from './form-standard.ts'
import type { IFormSetFieldOptions } from './form-handle.ts'
import { coreErrorText } from './text.ts'

export * from './form-standard.ts'

/** Stateful form controller with per-field subscriptions, Standard Schema, dynamic branches. */
export class FormRuntime<T extends Readonly<Record<string, unknown>> = Record<string, unknown>> {
  /** Owning model unit identifier for diagnostics and coded errors. */
  readonly #modelId: string
  /** DOM prefix used in `aria-describedby` ids. */
  readonly #formId: string
  /** Declarative model schema config (`fields`, `validate`, `dependencies`). */
  readonly #config: IModelConfig
  /** Optional custom field validators keyed by field name. */
  readonly #fieldValidators: Readonly<Record<string, IFieldValidator>>
  /** Optional display formatters keyed by field name. */
  readonly #fieldFormatters: Readonly<Record<string, IFieldFormatter>>
  /** Optional input string parsers keyed by field name. */
  readonly #fieldParsers: Readonly<Record<string, IFieldParser>>
  /** Optional custom form-level validator. */
  readonly #formValidator: IFormValidator | undefined
  /** Optional Standard Schema v1 validator (`~standard`). */
  readonly #schema: IStandardSchemaV1 | undefined
  /** Dependent field map: `sourceField -> dependentFields[]` re-validated on change. */
  readonly #dependencies: Readonly<Record<string, readonly string[]>>
  /** Language of the built-in rule messages; English with labels as written when absent. */
  #ruleText: IFieldRuleText | undefined
  /** Optional default submit callback. */
  readonly #onSubmit: ((values: T) => void | Promise<void>) | undefined
  /** Baseline initial values used to compute `dirty` and support `reset`. */
  #initial: T
  /** Current reactive snapshot read by `useSyncExternalStore`. */
  #snapshot: IFormSnapshot<T>
  /**
   * True when fields join validation only while their control is mounted; `reset` then keeps
   * registration.
   */
  readonly #registerOnMount: boolean
  /** Fields currently unregistered (e.g. inactive `when` or discriminated-union branch). */
  readonly #unregistered = new Set<string>()
  /** Whole-form subscribers notified on any snapshot change. */
  readonly #listeners = new Set<() => void>()
  /** Isolated per-field subscribers (`field -> listeners`). */
  readonly #fieldListeners = new Map<string, Set<() => void>>()
  /** Cached per-field snapshots for referential stability in `useSyncExternalStore`. */
  readonly #fieldSnapshots = new Map<string, IFormFieldSnapshot<unknown>>()
  /**
   * Value each field holds after its last programmatic write (`setFieldValue`). A field still
   * holding that value was not edited by the user since, so `onlyIfPristine` writes may replace it.
   * Cleared by `reset`.
   */
  readonly #filled = new Map<string, unknown>()
  /** Message returned to browser `beforeunload` dialog while dirty. */
  #leaveMessage = 'You have unsaved changes.'

  /** Creates a new `FormRuntime` initialized from `config` defaults and optional overrides. */
  constructor(modelId: string, config: IModelConfig, options?: IFormRuntimeOptions<T>) {
    this.#modelId = modelId
    this.#formId = options?.formId ?? modelId
    this.#config = config
    this.#fieldValidators = options?.fieldValidators ?? {}
    this.#fieldFormatters = options?.fieldFormatters ?? {}
    this.#fieldParsers = options?.fieldParsers ?? {}
    this.#formValidator = options?.formValidator
    this.#schema = isStandardSchema(options?.schema) ? options.schema : undefined
    this.#dependencies = options?.dependencies ?? config.dependencies ?? {}
    this.#onSubmit = options?.onSubmit
    this.#ruleText = options?.ruleText
    this.#initial = buildInitialValues<T>(config, options?.initialValues)
    this.#registerOnMount = options?.registerOnMount === true
    if (this.#registerOnMount)
      for (const field of Object.keys(config.fields)) this.#unregistered.add(field)
    this.#snapshot = {
      values: this.#initial,
      errors: {},
      touched: {},
      dirty: false,
      valid: true,
      submitting: false,
      submitted: false
    }
  }

  /** Returns the current immutable form snapshot. */
  getSnapshot = (): IFormSnapshot<T> => this.#snapshot

  /** True when any registered field differs from baseline initial values. */
  get dirty(): boolean {
    return this.#snapshot.dirty
  }

  /** Formats a model field value into a display string using its registered formatter if any. */
  getFormattedValue<K extends keyof T & string>(field: K): string {
    const value = this.#snapshot.values[field]
    const formatter = this.#fieldFormatters[field]
    if (formatter !== undefined) return formatter(value)
    if (value === undefined || value === null) return ''
    return String(value)
  }

  /** Parses a raw input string using the field's registered parser (or type fallback) and writes it. */
  setInputValue<K extends keyof T & string>(field: K, raw: string): void {
    const parsed = parseRawFieldInput(raw, this.#config.fields[field], this.#fieldParsers[field])
    this.setValue(field, parsed as T[K])
  }

  /**
   * Returns derived ARIA attributes (`aria-invalid`, `aria-describedby`, `aria-required`) for
   * `field`.
   */
  getFieldAria(field: string): IFieldAriaProps {
    return buildFieldAria(
      field,
      this.#config.fields[field],
      this.#snapshot.errors[field],
      this.#formId
    )
  }

  /** Returns a live-region validation error count summary. */
  getErrorSummary(): IFormErrorSummary {
    return buildErrorSummary(this.#snapshot.errors)
  }

  /** Returns confirm/submit button enablement and `disabledReason`. */
  getSubmitControl(): ISubmitControlState {
    return buildSubmitControlState(this.#snapshot)
  }

  /** Focuses the first invalid control inside `rootEl` matching `[name]` or `[data-field]`. */
  focusFirstInvalid(rootEl?: ParentNode | null): string | undefined {
    return focusFirstInvalidElement(rootEl, this.#snapshot.errors)
  }

  /** True when `field` is currently registered (not excluded by `when` or inactive branch). */
  isFieldRegistered(field: string): boolean {
    return !this.#unregistered.has(field)
  }

  /** Registers (or re-registers) a dynamically controlled field, initializing its default if absent. */
  registerField(field: string, defaultValue?: unknown): void {
    const wasUnreg = this.#unregistered.delete(field)
    if (!wasUnreg && field in this.#snapshot.values) return
    const spec = this.#config.fields[field]
    const nextVal =
      defaultValue !== undefined
        ? defaultValue
        : field in this.#snapshot.values
          ? this.#snapshot.values[field]
          : spec !== undefined
            ? fallbackFieldValue(spec)
            : ''
    const nextValues = { ...this.#snapshot.values, [field]: nextVal } as T
    this.#commit({ ...this.#snapshot, values: nextValues, dirty: this.#computeDirty(nextValues) }, [
      field
    ])
  }

  /** Unregisters a field so it is excluded from validation and stripped from submitted values. */
  unregisterField(field: string): void {
    if (this.#unregistered.has(field)) return
    this.#unregistered.add(field)
    const nextErrors: Record<string, string> = { ...this.#snapshot.errors }
    delete nextErrors[field]
    this.#commit(
      { ...this.#snapshot, errors: nextErrors, valid: Object.keys(nextErrors).length === 0 },
      [field]
    )
  }

  /**
   * Switches a discriminated-union branch: updates `discriminatorField`, unregisters all inactive
   * branch fields (stripping them from submitted values), and registers active branch fields.
   */
  switchBranch(
    discriminatorField: string,
    nextBranch: string,
    branchFields: Readonly<Record<string, readonly string[]>>
  ): void {
    /** Active fields belonging to `nextBranch`. */
    const activeSet = new Set(branchFields[nextBranch] ?? [])
    /** Affected fields notified via `#fieldListeners`. */
    const touchedFields = new Set<string>([discriminatorField])
    const nextValues: Record<string, unknown> = {
      ...this.#snapshot.values,
      [discriminatorField]: nextBranch
    }
    const nextErrors: Record<string, string> = { ...this.#snapshot.errors }

    for (const [branchName, fields] of Object.entries(branchFields)) {
      if (branchName === nextBranch) continue
      for (const f of fields) {
        if (activeSet.has(f)) continue
        this.#unregistered.add(f)
        delete nextValues[f]
        delete nextErrors[f]
        touchedFields.add(f)
      }
    }
    for (const f of activeSet) {
      this.#unregistered.delete(f)
      if (!(f in nextValues)) {
        const spec = this.#config.fields[f]
        nextValues[f] = spec !== undefined ? fallbackFieldValue(spec) : ''
      }
      touchedFields.add(f)
    }

    const typedValues = nextValues as T
    this.#commit(
      {
        ...this.#snapshot,
        values: typedValues,
        touched: { ...this.#snapshot.touched, [discriminatorField]: true },
        errors: nextErrors,
        dirty: this.#computeDirty(typedValues),
        valid: Object.keys(nextErrors).length === 0
      },
      [...touchedFields]
    )
  }

  /** Returns active form values with all unregistered branch/`when` fields stripped out. */
  getSubmittableValues(): T {
    return this.#activeValues(this.#snapshot.values)
  }

  /**
   * Sets one field value, re-validates the field and any `dependencies[field]`, and notifies ONLY
   * changed fields.
   */
  setValue<K extends keyof T & string>(field: K, value: T[K]): void {
    const nextValues = { ...this.#snapshot.values, [field]: value } as T
    const nextTouched = { ...this.#snapshot.touched, [field]: true }
    const dirty = this.#computeDirty(nextValues)
    /** Mutable error map copy when any field is re-validated. */
    let nextErrors: Record<string, string> | undefined
    /** Fields whose error/value state changed in this update. */
    const changedFields: string[] = [field]
    /** Fields to re-validate: `field` plus declared dependent fields. */
    const toCheck = [field, ...(this.#dependencies[field] ?? [])]
    for (const name of toCheck) {
      if (this.#unregistered.has(name)) continue
      const spec = this.#config.fields[name]
      const shouldCheck =
        name === field
          ? name in this.#snapshot.errors || this.#snapshot.submitted
          : name in this.#snapshot.errors ||
            this.#snapshot.touched[name] === true ||
            this.#snapshot.submitted
      if (spec !== undefined && shouldCheck) {
        const msg = liveFieldMessage(
          this.#schema,
          name,
          spec,
          this.#activeValues(nextValues),
          this.#fieldValidators[name],
          this.#ruleText
        )
        nextErrors ??= { ...this.#snapshot.errors }
        if (msg === undefined) delete nextErrors[name]
        else nextErrors[name] = msg
        if (name !== field) changedFields.push(name)
      }
    }
    const finalErrors = nextErrors ?? this.#snapshot.errors
    this.#commit(
      {
        ...this.#snapshot,
        values: nextValues,
        touched: nextTouched,
        errors: finalErrors,
        dirty,
        valid: Object.keys(finalErrors).length === 0
      },
      changedFields
    )
  }

  /**
   * Validates every registered field, form-level validator, and synchronous Standard Schema,
   * returning errors.
   */
  validate(): Readonly<Record<string, string>> {
    const active = this.getSubmittableValues()
    const errors = this.#collectLocalErrors(active)
    if (this.#schema !== undefined) {
      const outcome = validateStandardSchema(this.#schema, active)
      if (!(outcome instanceof Promise) && !outcome.ok) {
        for (const [k, msg] of Object.entries(outcome.errors)) {
          if (!(k in errors)) errors[k] = msg
        }
      }
    }
    this.#commit({ ...this.#snapshot, errors, valid: Object.keys(errors).length === 0 })
    return errors
  }

  /**
   * Switches the language of the built-in rule messages and rewrites the field errors shown now in
   * it. An error a rule does not produce (a form validator, an async schema) keeps its text.
   */
  setRuleText(text: IFieldRuleText | undefined): void {
    if (text?.locale === this.#ruleText?.locale && text?.label === this.#ruleText?.label) return
    this.#ruleText = text
    /** Fields showing an error now. */
    const shown = Object.keys(this.#snapshot.errors)
    if (shown.length === 0) return
    this.#commit({ ...this.#snapshot, errors: this.#relocalizedErrors(shown) }, shown)
  }

  /** Errors of `fields` written again in the current rule language. */
  #relocalizedErrors(fields: readonly string[]): Record<string, string> {
    /** Errors after the rewrite. */
    const errors = { ...this.#snapshot.errors }
    /** Values the rules read. */
    const active = this.#activeValues(this.#snapshot.values)
    for (const name of fields) {
      /** Model rules of the field. */
      const spec = this.#config.fields[name]
      if (spec === undefined) continue
      /** Message in the current language, when a rule produces one. */
      const msg = liveFieldMessage(
        this.#schema,
        name,
        spec,
        active,
        this.#fieldValidators[name],
        this.#ruleText
      )
      if (msg !== undefined) errors[name] = msg
    }
    return errors
  }

  /** Validates synchronously and awaits any async Standard Schema validation. */
  async validateAsync(): Promise<Readonly<Record<string, string>>> {
    const active = this.getSubmittableValues()
    const errors = this.#collectLocalErrors(active)
    if (this.#schema !== undefined) {
      const outcome = await validateStandardSchema(this.#schema, active)
      if (!outcome.ok) {
        for (const [k, msg] of Object.entries(outcome.errors)) {
          if (!(k in errors)) errors[k] = msg
        }
      }
    }
    this.#commit({ ...this.#snapshot, errors, valid: Object.keys(errors).length === 0 })
    return errors
  }

  /**
   * Validates only `fields` (field rules, form validator and Standard Schema, awaited), marks them
   * touched and returns their errors in list order. Errors of other fields stay as they are;
   * unregistered fields are skipped. Backs the `validateForm` step of a multi-step form.
   */
  async validateFields(fields: readonly string[]): Promise<Readonly<Record<string, string>>> {
    /** Values the rules and the schema read. */
    const active = this.getSubmittableValues()
    /** Errors of every registered field; the listed ones are picked below. */
    const all = this.#collectLocalErrors(active)
    if (this.#schema !== undefined) {
      /** Schema verdict over the active values. */
      const outcome = await validateStandardSchema(this.#schema, active)
      if (!outcome.ok) {
        for (const [k, msg] of Object.entries(outcome.errors)) if (!(k in all)) all[k] = msg
      }
    }
    return this.#applyFieldErrors(fields, all)
  }

  /** Writes the errors `all` holds for the registered `fields` and marks them touched. */
  #applyFieldErrors(
    fields: readonly string[],
    all: Readonly<Record<string, string>>
  ): Readonly<Record<string, string>> {
    /** Errors of the listed fields, in list order. */
    const picked: Record<string, string> = {}
    /** Error map after the write. */
    const errors: Record<string, string> = { ...this.#snapshot.errors }
    /** Touched flags after the write. */
    const touched: Record<string, boolean> = { ...this.#snapshot.touched }
    /** Listed fields that are registered. */
    const checked: string[] = []
    for (const field of fields) {
      if (this.#unregistered.has(field)) continue
      checked.push(field)
      touched[field] = true
      /** Message of the field, when invalid. */
      const msg = all[field]
      if (msg === undefined) delete errors[field]
      else {
        errors[field] = msg
        picked[field] = msg
      }
    }
    this.#commit(
      { ...this.#snapshot, errors, touched, valid: Object.keys(errors).length === 0 },
      checked
    )
    return picked
  }

  /**
   * True when the user has not edited `field`: it holds its default value, or the value the last
   * `setFieldValue` left there.
   */
  isFieldPristine(field: string): boolean {
    /** Current value of the field. */
    const value = this.#snapshot.values[field]
    if (Object.is(value, this.#initial[field])) return true
    return this.#filled.has(field) && Object.is(value, this.#filled.get(field))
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

  /**
   * Validates (including async Standard Schema) and invokes `handler` with stripped submittable
   * values.
   */
  async submit(handler?: (values: T) => void | Promise<void>): Promise<boolean> {
    const errors = await this.validateAsync()
    if (Object.keys(errors).length > 0) {
      this.#commit({ ...this.#snapshot, submitted: true })
      return false
    }
    const runner = handler ?? this.#onSubmit
    this.#commit({ ...this.#snapshot, submitting: true })
    try {
      const payload = this.getSubmittableValues()
      if (runner !== undefined) await runner(payload)
      this.#initial = this.#snapshot.values
      this.#commit({
        ...this.#snapshot,
        submitting: false,
        submitted: true,
        dirty: false,
        valid: true
      })
      return true
    } catch (error) {
      this.#commit({ ...this.#snapshot, submitting: false })
      throw createCoreError(
        CoreErrorCode.FORM_SUBMIT_FAILED,
        coreErrorText.formSubmitFailed(
          this.#modelId,
          error instanceof Error ? error.message : String(error)
        ),
        error
      )
    }
  }

  /** Resets values, errors, touched flags, and dirty state back to baseline (or `nextInitial`). */
  reset(nextInitial?: Partial<T>): void {
    if (nextInitial !== undefined) this.#initial = buildInitialValues<T>(this.#config, nextInitial)
    if (!this.#registerOnMount) this.#unregistered.clear()
    this.#filled.clear()
    this.#commit({
      values: this.#initial,
      errors: {},
      touched: {},
      dirty: false,
      valid: true,
      submitting: false,
      submitted: false
    })
  }

  /** Returns a referentially stable snapshot for one field (used by `useFormField`). */
  getFieldSnapshot<K extends keyof T & string>(field: K): IFormFieldSnapshot<T[K]> {
    const cached = this.#fieldSnapshots.get(field)
    if (cached !== undefined) return cached as IFormFieldSnapshot<T[K]>
    const snap = this.#buildFieldSnapshot(field)
    this.#fieldSnapshots.set(field, snap)
    return snap as IFormFieldSnapshot<T[K]>
  }

  /** Subscribes a listener exclusively to changes affecting `field` (O(1) per-field isolation). */
  subscribeField(field: string, listener: () => void): () => void {
    let bucket = this.#fieldListeners.get(field)
    if (bucket === undefined) {
      bucket = new Set()
      this.#fieldListeners.set(field, bucket)
    }
    bucket.add(listener)
    return () => {
      bucket?.delete(listener)
      if (bucket && bucket.size === 0) this.#fieldListeners.delete(field)
    }
  }

  /** Subscribes a listener to whole-form snapshot changes; returns an unsubscribe callback. */
  subscribe = (listener: () => void): (() => void) => {
    this.#listeners.add(listener)
    return () => {
      this.#listeners.delete(listener)
    }
  }

  /** Handles `window` `beforeunload` events whenever `#snapshot.dirty` is true. */
  #onBeforeUnload = (event: BeforeUnloadEvent): string | undefined => {
    if (!this.#snapshot.dirty) return undefined
    event.preventDefault()
    event.returnValue = this.#leaveMessage
    return this.#leaveMessage
  }

  /** Attaches a browser `beforeunload` guard prompting before navigation while `dirty` is true. */
  attachLeavePrompt(message = 'You have unsaved changes.'): () => void {
    if (typeof window === 'undefined') return () => {}
    this.#leaveMessage = message
    window.addEventListener('beforeunload', this.#onBeforeUnload)
    return () => {
      window.removeEventListener('beforeunload', this.#onBeforeUnload)
    }
  }

  /** Runs declarative field rules and custom field/form validators over registered fields. */
  #collectLocalErrors(activeValues: T): Record<string, string> {
    return collectLocalFormErrors(
      this.#config,
      activeValues,
      this.#unregistered,
      this.#fieldValidators,
      this.#formValidator,
      this.#schema,
      this.#ruleText
    )
  }

  /** `values` without unregistered fields, as the schema sees them on submit. */
  #activeValues(values: T): T {
    if (this.#unregistered.size === 0) return values
    const out: Record<string, unknown> = {}
    for (const [key, value] of Object.entries(values))
      if (!this.#unregistered.has(key)) out[key] = value
    return out as T
  }

  /** Computes whether any registered field in `values` differs from `#initial`. */
  #computeDirty(values: T): boolean {
    for (const name of Object.keys(this.#config.fields)) {
      if (this.#unregistered.has(name)) continue
      if (!Object.is(values[name], this.#initial[name])) return true
    }
    return false
  }

  /** Constructs a fresh `IFormFieldSnapshot` for `field`. */
  #buildFieldSnapshot(field: string): IFormFieldSnapshot<unknown> {
    return {
      field,
      value: this.#snapshot.values[field],
      formattedValue: this.getFormattedValue(field as keyof T & string),
      error: this.#snapshot.errors[field],
      touched: this.#snapshot.touched[field] === true,
      registered: !this.#unregistered.has(field),
      aria: this.getFieldAria(field)
    }
  }

  /**
   * Commits `next`, updates ONLY affected per-field caches/subscribers, and notifies whole-form
   * listeners.
   */
  #commit(next: IFormSnapshot<T>, hintFields?: readonly string[]): void {
    const prev = this.#snapshot
    this.#snapshot = next
    /** Candidate field names whose isolated subscribers may need notification. */
    const candidates = hintFields ?? [
      ...new Set([...this.#fieldListeners.keys(), ...this.#fieldSnapshots.keys()])
    ]
    for (const field of candidates) {
      const prevSnap = this.#fieldSnapshots.get(field)
      const nextReg = !this.#unregistered.has(field)
      const changed =
        prevSnap === undefined ||
        !Object.is(prev.values[field], next.values[field]) ||
        prev.errors[field] !== next.errors[field] ||
        (prev.touched[field] === true) !== (next.touched[field] === true) ||
        prevSnap.registered !== nextReg
      if (!changed) continue
      this.#fieldSnapshots.set(field, this.#buildFieldSnapshot(field))
      const bucket = this.#fieldListeners.get(field)
      if (bucket !== undefined) {
        for (const listener of bucket) listener()
      }
    }
    for (const listener of this.#listeners) listener()
  }
}
