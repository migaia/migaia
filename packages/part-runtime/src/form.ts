/**
 * First-class reactive form & validation runtime (`@migaia/part-runtime`):
 *
 * - Dynamic field list (`addField`, `removeField`, `reorderField`, `setFields`)
 * - Conditional field visibility (`when`)
 * - Built-in sync rules (`required`, `minLength`, `maxLength`, `min`, `max`, `pattern`, `matchField`)
 * - Custom sync & async validators with stale-check cancellation (`AbortController` + generation
 *   token)
 * - Reactive snapshot (`errors`, `touched`, `isValid`, `isValidating`, `submit(onValid)` gating)
 */

/** Context passed to a custom field validator. */
export type IFormValidatorContext = {
  readonly name: string
  readonly signal: AbortSignal
}

/** Custom synchronous or asynchronous field validator returning an error message when invalid. */
export type IFormFieldValidator = (
  value: unknown,
  values: Readonly<Record<string, unknown>>,
  context: IFormValidatorContext
) => string | undefined | null | Promise<string | undefined | null>

/** Declarative and custom validation rules for a form field. */
export type IFormFieldRules = {
  readonly required?: boolean | string
  readonly minLength?: number | { readonly value: number; readonly message?: string }
  readonly maxLength?: number | { readonly value: number; readonly message?: string }
  readonly min?: number | { readonly value: number; readonly message?: string }
  readonly max?: number | { readonly value: number; readonly message?: string }
  readonly pattern?:
    | RegExp
    | string
    | { readonly value: RegExp | string; readonly message?: string }
  readonly matchField?: string | { readonly field: string; readonly message?: string }
  readonly validate?: IFormFieldValidator
}

/** Declarative or callback condition controlling whether a field is visible and validated. */
export type IFormFieldWhen =
  | ((values: Readonly<Record<string, unknown>>) => boolean)
  | {
      readonly field: string
      readonly equals?: unknown
      readonly notEquals?: unknown
      readonly truthy?: boolean
    }

/** Configuration for one field managed by `FormRuntime` or `validateForm`. */
export type IFormFieldConfig = {
  readonly name: string
  readonly label?: string
  readonly defaultValue?: unknown
  readonly when?: IFormFieldWhen
  readonly rules?: IFormFieldRules
}

/** Result returned by `validateForm` and `validateFormAsync`. */
export type IFormValidationResult = {
  readonly valid: boolean
  readonly errors: Readonly<Record<string, string | undefined>>
  readonly visibleFields: readonly string[]
}

/** Immutable reactive state snapshot returned by `FormRuntime.get()`. */
export type IFormSnapshot = {
  readonly fields: readonly IFormFieldConfig[]
  readonly visibleFields: readonly string[]
  readonly values: Readonly<Record<string, unknown>>
  readonly errors: Readonly<Record<string, string | undefined>>
  readonly touched: Readonly<Record<string, boolean>>
  readonly validating: Readonly<Record<string, boolean>>
  readonly isValid: boolean
  readonly isValidating: boolean
  readonly isSubmitting: boolean
  readonly submitCount: number
}

/** Constructor options for `FormRuntime`. */
export type IFormRuntimeOptions = {
  readonly fields?: readonly IFormFieldConfig[]
  readonly initialValues?: Readonly<Record<string, unknown>>
}

/** Active async validation handle tracked per field for stale-check cancellation. */
type IAsyncValidationSlot = {
  readonly gen: number
  readonly controller: AbortController
  promise?: Promise<void>
}

/** Returns true when a value is treated as empty for `required` checks. */
function isEmptyValue(value: unknown): boolean {
  if (value === undefined || value === null || value === false) return true
  if (typeof value === 'string') return value.trim().length === 0
  if (Array.isArray(value)) return value.length === 0
  return false
}

/** Returns true when a value is a Promise-like thenable. */
function isThenable(value: unknown): value is Promise<string | undefined | null> {
  return (
    typeof value === 'object' &&
    value !== null &&
    'then' in value &&
    typeof (value as { then?: unknown }).then === 'function'
  )
}

/** Evaluates a field's conditional visibility (`when`) predicate against form values. */
export function evaluateFormWhen(
  when: IFormFieldWhen | undefined,
  values: Readonly<Record<string, unknown>>
): boolean {
  if (when === undefined) return true
  if (typeof when === 'function') return Boolean(when(values))
  /** Referenced dependency field value. */
  const depVal = values[when.field]
  if ('equals' in when && when.equals !== undefined) return Object.is(depVal, when.equals)
  if ('notEquals' in when && when.notEquals !== undefined) return !Object.is(depVal, when.notEquals)
  if (when.truthy === false) return !depVal
  return Boolean(depVal)
}

/** Evaluates all synchronous declarative rules for one visible field. */
export function validateFieldSync(
  field: IFormFieldConfig,
  values: Readonly<Record<string, unknown>>
): string | undefined {
  if (!evaluateFormWhen(field.when, values)) return undefined
  /** Field validation rules. */
  const rules = field.rules
  if (!rules) return undefined
  /** Human-readable field label for default error messages. */
  const label = field.label ?? field.name
  /** Current field value. */
  const value = values[field.name]

  if (rules.required) {
    if (isEmptyValue(value)) {
      return typeof rules.required === 'string' ? rules.required : `${label} is required`
    }
  }

  /** True when the field value is absent/blank (skips optional length/range/pattern rules). */
  const blank = value === undefined || value === null || value === ''

  if (!blank && rules.minLength !== undefined) {
    /** Minimum required length. */
    const minLen = typeof rules.minLength === 'number' ? rules.minLength : rules.minLength.value
    /** Custom message when provided. */
    const msg = typeof rules.minLength === 'number' ? undefined : rules.minLength.message
    /** Observed length for string or array values. */
    const actualLen =
      typeof value === 'string' || Array.isArray(value) ? value.length : String(value).length
    if (actualLen < minLen) return msg ?? `${label} must be at least ${minLen} characters`
  }

  if (!blank && rules.maxLength !== undefined) {
    /** Maximum allowed length. */
    const maxLen = typeof rules.maxLength === 'number' ? rules.maxLength : rules.maxLength.value
    /** Custom message when provided. */
    const msg = typeof rules.maxLength === 'number' ? undefined : rules.maxLength.message
    /** Observed length for string or array values. */
    const actualLen =
      typeof value === 'string' || Array.isArray(value) ? value.length : String(value).length
    if (actualLen > maxLen) return msg ?? `${label} must be at most ${maxLen} characters`
  }

  if (!blank && rules.min !== undefined) {
    /** Minimum allowed numeric value. */
    const minVal = typeof rules.min === 'number' ? rules.min : rules.min.value
    /** Custom message when provided. */
    const msg = typeof rules.min === 'number' ? undefined : rules.min.message
    /** Parsed numeric value. */
    const num = typeof value === 'number' ? value : Number(value)
    if (Number.isNaN(num) || num < minVal) return msg ?? `${label} must be at least ${minVal}`
  }

  if (!blank && rules.max !== undefined) {
    /** Maximum allowed numeric value. */
    const maxVal = typeof rules.max === 'number' ? rules.max : rules.max.value
    /** Custom message when provided. */
    const msg = typeof rules.max === 'number' ? undefined : rules.max.message
    /** Parsed numeric value. */
    const num = typeof value === 'number' ? value : Number(value)
    if (Number.isNaN(num) || num > maxVal) return msg ?? `${label} must be at most ${maxVal}`
  }

  if (!blank && rules.pattern !== undefined) {
    /** Raw regex or pattern descriptor. */
    const rawPattern =
      rules.pattern instanceof RegExp || typeof rules.pattern === 'string'
        ? rules.pattern
        : rules.pattern.value
    /** Custom message when provided. */
    const msg =
      rules.pattern instanceof RegExp || typeof rules.pattern === 'string'
        ? undefined
        : rules.pattern.message
    /** Compiled regular expression. */
    const regex = rawPattern instanceof RegExp ? rawPattern : new RegExp(rawPattern)
    if (!regex.test(String(value))) return msg ?? `${label} does not match required format`
  }

  if (rules.matchField !== undefined) {
    /** Target field name that this field must equal. */
    const targetField =
      typeof rules.matchField === 'string' ? rules.matchField : rules.matchField.field
    /** Custom mismatch message when provided. */
    const msg = typeof rules.matchField === 'string' ? undefined : rules.matchField.message
    if (!Object.is(value, values[targetField])) {
      return msg ?? `${label} must match ${targetField}`
    }
  }

  return undefined
}

/**
 * Synchronously validates all visible fields (declarative rules + synchronous custom validators).
 * Async custom validators returning a Promise are evaluated by `validateFormAsync` and
 * `FormRuntime`.
 */
export function validateForm(
  fields: readonly IFormFieldConfig[],
  values: Readonly<Record<string, unknown>>
): IFormValidationResult {
  /** Abort controller passed to synchronous custom validators. */
  const controller = new AbortController()
  /** Visible field names in order. */
  const visibleFields: string[] = []
  /** Collected field errors. */
  const errors: Record<string, string | undefined> = {}
  /** Overall validity flag. */
  let valid = true

  for (const field of fields) {
    if (!evaluateFormWhen(field.when, values)) continue
    visibleFields.push(field.name)
    /** Synchronous rule error. */
    let error = validateFieldSync(field, values)
    if (error === undefined && field.rules?.validate) {
      /** Custom validator return value. */
      const custom = field.rules.validate(values[field.name], values, {
        name: field.name,
        signal: controller.signal
      })
      if (!isThenable(custom) && typeof custom === 'string' && custom.length > 0) {
        error = custom
      }
    }
    if (error !== undefined) {
      errors[field.name] = error
      valid = false
    }
  }

  return { valid, errors, visibleFields }
}

/** Validates all visible fields including both synchronous and asynchronous custom validators. */
export async function validateFormAsync(
  fields: readonly IFormFieldConfig[],
  values: Readonly<Record<string, unknown>>,
  signal?: AbortSignal
): Promise<IFormValidationResult> {
  /** Fallback AbortController when caller does not supply a signal. */
  const fallbackController = signal ? undefined : new AbortController()
  /** Active signal passed to custom validators. */
  const activeSignal = signal ?? fallbackController!.signal
  /** Visible field names in order. */
  const visibleFields: string[] = []
  /** Collected errors across visible fields. */
  const errors: Record<string, string | undefined> = {}
  /** Pending async validator tasks. */
  const asyncTasks: Promise<void>[] = []

  for (const field of fields) {
    if (!evaluateFormWhen(field.when, values)) continue
    visibleFields.push(field.name)
    /** Synchronous rule error. */
    const syncError = validateFieldSync(field, values)
    if (syncError !== undefined) {
      errors[field.name] = syncError
      continue
    }
    if (field.rules?.validate) {
      /** Custom validator result (sync or Promise). */
      const res = field.rules.validate(values[field.name], values, {
        name: field.name,
        signal: activeSignal
      })
      if (isThenable(res)) {
        asyncTasks.push(
          res.then((msg) => {
            if (!activeSignal.aborted && typeof msg === 'string' && msg.length > 0) {
              errors[field.name] = msg
            }
          })
        )
      } else if (typeof res === 'string' && res.length > 0) {
        errors[field.name] = res
      }
    }
  }

  if (asyncTasks.length > 0) await Promise.all(asyncTasks)

  /** True when zero visible fields carry errors. */
  const valid = Object.keys(errors).length === 0
  return { valid, errors, visibleFields }
}

/** Builds a field lookup map (`name -> config`) in O(n). */
function indexFieldsByName(fields: readonly IFormFieldConfig[]): Map<string, IFormFieldConfig> {
  /** Indexed field map. */
  const map = new Map<string, IFormFieldConfig>()
  for (const field of fields) map.set(field.name, field)
  return map
}

/** Computes initial values from field `defaultValue`s and explicit `initialValues`. */
function buildInitialValues(
  fields: readonly IFormFieldConfig[],
  initialValues?: Readonly<Record<string, unknown>>
): Record<string, unknown> {
  /** Merged initial values object. */
  const out: Record<string, unknown> = {}
  for (const field of fields) {
    if (field.defaultValue !== undefined) out[field.name] = field.defaultValue
  }
  if (initialValues) {
    for (const [k, v] of Object.entries(initialValues)) out[k] = v
  }
  return out
}

/**
 * Reactive form controller supporting dynamic field lists, conditional visibility (`when`), sync
 * and async validation with stale-check cancellation, touched tracking, and submit gating.
 */
export class FormRuntime {
  /** Ordered field configurations (mutated immutably on add/remove/reorder). */
  #fields: readonly IFormFieldConfig[]
  /** O(1) field config lookup by field name. */
  #fieldsByName: Map<string, IFormFieldConfig>
  /** Initial field configs preserved for `reset()`. */
  readonly #initialFields: readonly IFormFieldConfig[]
  /** Initial explicit values preserved for `reset()`. */
  readonly #initialValues: Readonly<Record<string, unknown>> | undefined
  /** Current field values keyed by name. */
  #values: Record<string, unknown>
  /** Current field validation errors keyed by name. */
  #errors: Record<string, string | undefined> = {}
  /** Touched state per field name. */
  #touched: Record<string, boolean> = {}
  /** Per-field async validation in-flight flags. */
  #validating: Record<string, boolean> = {}
  /** Per-field generation counter & AbortController for stale async cancellation. */
  readonly #asyncSlots = new Map<string, IAsyncValidationSlot>()
  /** Monotonic counter for async validation tokens. */
  #genCounter = 0
  /** Monotonic version incremented on every value/field/reset mutation to detect mid-validate races. */
  #mutationVersion = 0
  /** True while `submit(onValid)` callback is executing. */
  #isSubmitting = false
  /** Number of `submit()` attempts performed since creation or last `reset()`. */
  #submitCount = 0
  /** Registered subscriber callbacks. */
  readonly #listeners = new Set<() => void>()
  /** Cached immutable snapshot returned by `get()`. */
  #snapshot: IFormSnapshot

  /** Creates a reactive `FormRuntime` from initial fields and values. */
  constructor(options: IFormRuntimeOptions = {}) {
    this.#fields = [...(options.fields ?? [])]
    this.#initialFields = [...this.#fields]
    this.#fieldsByName = indexFieldsByName(this.#fields)
    this.#initialValues = options.initialValues ? { ...options.initialValues } : undefined
    this.#values = buildInitialValues(this.#fields, this.#initialValues)
    this.#recomputeSyncErrors()
    this.#snapshot = this.#buildSnapshot()
  }

  /** Returns the current immutable form snapshot. */
  get(): IFormSnapshot {
    return this.#snapshot
  }

  /** Subscribes to form state changes and returns an unsubscribe disposer. */
  subscribe(listener: () => void): () => void {
    this.#listeners.add(listener)
    return () => {
      this.#listeners.delete(listener)
    }
  }

  /** Sets one field value, updates visibility & sync validation, and runs custom/async validator. */
  setValue(name: string, value: unknown): void {
    if (Object.is(this.#values[name], value)) return
    this.#mutationVersion += 1
    this.#values = { ...this.#values, [name]: value }
    this.#touched = { ...this.#touched, [name]: true }
    this.#validateAfterMutation([name])
  }

  /** Applies multiple field value updates in one notification batch. */
  setValues(patch: Readonly<Record<string, unknown>>): void {
    /** Changed field names in this batch. */
    const changed: string[] = []
    /** Cloned values record. */
    const next = { ...this.#values }
    for (const [k, v] of Object.entries(patch)) {
      if (!Object.is(next[k], v)) {
        next[k] = v
        changed.push(k)
      }
    }
    if (changed.length === 0) return
    this.#mutationVersion += 1
    this.#values = next
    this.#validateAfterMutation(changed)
  }

  /** Marks a field as touched and validates it. */
  touch(name: string): void {
    if (!this.#touched[name]) {
      this.#touched = { ...this.#touched, [name]: true }
    }
    /** Field configuration if registered. */
    const field = this.#fieldsByName.get(name)
    if (field) {
      this.#runSingleFieldValidation(field)
    }
    this.#commit()
  }

  /**
   * Adds a field dynamically at the end or at an optional index (cancels stale async checks on
   * replace).
   */
  addField(field: IFormFieldConfig, index?: number): void {
    this.#mutationVersion += 1
    if (this.#fieldsByName.has(field.name)) {
      this.#cancelFieldAsync(field.name)
      this.#fields = this.#fields.map((f) => (f.name === field.name ? field : f))
    } else if (index !== undefined && index >= 0 && index < this.#fields.length) {
      /** Next field array with insertion. */
      const nextFields = [...this.#fields]
      nextFields.splice(index, 0, field)
      this.#fields = nextFields
    } else {
      this.#fields = [...this.#fields, field]
    }
    this.#fieldsByName.set(field.name, field)
    if (!(field.name in this.#values) && field.defaultValue !== undefined) {
      this.#values = { ...this.#values, [field.name]: field.defaultValue }
    }
    this.#recomputeSyncErrors()
    this.#commit()
  }

  /** Removes a field by name, cancelling any in-flight async validation for it. */
  removeField(name: string): void {
    if (!this.#fieldsByName.has(name)) return
    this.#mutationVersion += 1
    this.#cancelFieldAsync(name)
    this.#fields = this.#fields.filter((f) => f.name !== name)
    this.#fieldsByName.delete(name)
    /** Next errors without removed field. */
    const nextErrors = { ...this.#errors }
    delete nextErrors[name]
    this.#errors = nextErrors
    /** Next touched map without removed field. */
    const nextTouched = { ...this.#touched }
    delete nextTouched[name]
    this.#touched = nextTouched
    /** Next values map without removed field. */
    const nextValues = { ...this.#values }
    delete nextValues[name]
    this.#values = nextValues
    this.#recomputeSyncErrors()
    this.#commit()
  }

  /** Moves the field at `fromIndex` to `toIndex` in O(n). */
  reorderField(fromIndex: number, toIndex: number): void {
    if (
      fromIndex === toIndex ||
      fromIndex < 0 ||
      toIndex < 0 ||
      fromIndex >= this.#fields.length ||
      toIndex >= this.#fields.length
    ) {
      return
    }
    /** Reordered copy of fields. */
    const next = [...this.#fields]
    /** Moved field entry. */
    const [moved] = next.splice(fromIndex, 1)
    next.splice(toIndex, 0, moved)
    this.#fields = next
    this.#commit()
  }

  /** Replaces the entire field list cleanly and cancels stale async validators. */
  setFields(fields: readonly IFormFieldConfig[]): void {
    this.#mutationVersion += 1
    /** New field lookup map. */
    const nextMap = indexFieldsByName(fields)
    for (const [prevName, prevField] of this.#fieldsByName.entries()) {
      /** Replacement field config, if still present. */
      const nextField = nextMap.get(prevName)
      if (!nextField || nextField.rules?.validate !== prevField.rules?.validate) {
        this.#cancelFieldAsync(prevName)
      }
    }
    this.#fields = [...fields]
    this.#fieldsByName = nextMap
    /** Merged values initializing defaults for newly added fields. */
    const nextValues = { ...this.#values }
    for (const field of this.#fields) {
      if (!(field.name in nextValues) && field.defaultValue !== undefined) {
        nextValues[field.name] = field.defaultValue
      }
    }
    this.#values = nextValues
    this.#recomputeSyncErrors()
    this.#commit()
  }

  /** Validates one field (sync + async with stale-check cancellation) and returns its error. */
  async validateField(name: string): Promise<string | undefined> {
    /** Target field config. */
    const field = this.#fieldsByName.get(name)
    if (!field) return undefined
    /** Pending async validation promise if triggered. */
    const pending = this.#runSingleFieldValidation(field)
    this.#commit()
    if (pending) await pending
    return this.#errors[name]
  }

  /**
   * Validates every visible field (sync + async) and returns true only when all async checks settle
   * without being superseded by mid-flight mutations and zero visible fields have errors.
   */
  async validate(): Promise<boolean> {
    /** Mutation epoch captured at start of this validation pass. */
    const startVersion = this.#mutationVersion
    /** Pending async validation promises launched in this pass. */
    const pending: Promise<void>[] = []
    for (const field of this.#fields) {
      /** Optional async validation promise for this field. */
      const task = this.#runSingleFieldValidation(field)
      if (task) pending.push(task)
    }
    this.#commit()
    if (pending.length > 0) await Promise.all(pending)
    while (this.#asyncSlots.size > 0) {
      /** Currently active async validation promises superseding earlier runs. */
      const activePromises: Promise<void>[] = []
      for (const slot of this.#asyncSlots.values()) {
        if (slot.promise) activePromises.push(slot.promise)
      }
      if (activePromises.length === 0) break
      await Promise.all(activePromises)
    }
    if (this.#mutationVersion !== startVersion) return false
    if (this.#snapshot.isValidating) return false
    return this.#snapshot.isValid
  }

  /**
   * Marks visible fields touched, validates all sync & async rules, and calls `onValid` only when
   * every visible field passes without mid-submit superseding mutations.
   */
  async submit(
    onValid: (values: Readonly<Record<string, unknown>>) => void | Promise<void>
  ): Promise<boolean> {
    this.#submitCount += 1
    /** Next touched map marking every visible field touched. */
    const nextTouched = { ...this.#touched }
    for (const field of this.#fields) {
      if (evaluateFormWhen(field.when, this.#values)) {
        nextTouched[field.name] = true
      }
    }
    this.#touched = nextTouched
    /** Validation outcome after awaiting sync and async validators. */
    const ok = await this.validate()
    if (!ok) return false

    /** Snapshot of visible field values passed to `onValid`. */
    const visibleValues: Record<string, unknown> = {}
    for (const field of this.#fields) {
      if (evaluateFormWhen(field.when, this.#values)) {
        visibleValues[field.name] = this.#values[field.name]
      }
    }

    this.#isSubmitting = true
    this.#commit()
    try {
      await onValid(visibleValues)
    } finally {
      this.#isSubmitting = false
      this.#commit()
    }
    return true
  }

  /** Resets values, errors, touched state, and cancels all in-flight async validations. */
  reset(nextValues?: Readonly<Record<string, unknown>>): void {
    this.#mutationVersion += 1
    for (const name of this.#asyncSlots.keys()) this.#cancelFieldAsync(name)
    this.#fields = [...this.#initialFields]
    this.#fieldsByName = indexFieldsByName(this.#fields)
    this.#values = buildInitialValues(this.#fields, nextValues ?? this.#initialValues)
    this.#errors = {}
    this.#touched = {}
    this.#validating = {}
    this.#submitCount = 0
    this.#isSubmitting = false
    this.#recomputeSyncErrors()
    this.#commit()
  }

  /** Aborts all active async validators and releases subscriber references. */
  dispose(): void {
    for (const name of this.#asyncSlots.keys()) this.#cancelFieldAsync(name)
    this.#listeners.clear()
  }

  /** Cancels any active async validation for `name` and clears its validating flag. */
  #cancelFieldAsync(name: string): void {
    /** Existing async slot. */
    const existing = this.#asyncSlots.get(name)
    if (existing) {
      existing.controller.abort()
      this.#asyncSlots.delete(name)
    }
    if (this.#validating[name]) {
      /** Next validating map. */
      const nextVal = { ...this.#validating }
      delete nextVal[name]
      this.#validating = nextVal
    }
  }

  /** Runs sync validation across all visible fields and clears errors on hidden fields. */
  #recomputeSyncErrors(): void {
    /** Next errors map. */
    const nextErrors: Record<string, string | undefined> = {}
    for (const field of this.#fields) {
      if (!evaluateFormWhen(field.when, this.#values)) {
        this.#cancelFieldAsync(field.name)
        continue
      }
      /** Sync rule error for this field. */
      const syncErr = validateFieldSync(field, this.#values)
      if (syncErr !== undefined) {
        nextErrors[field.name] = syncErr
      } else if (this.#errors[field.name] !== undefined && field.rules?.validate) {
        // Preserve active async/custom error until re-validated by value change or validate().
        nextErrors[field.name] = this.#errors[field.name]
      }
    }
    this.#errors = nextErrors
  }

  /** Re-validates mutated fields plus any fields whose `matchField` or `when` depends on them. */
  #validateAfterMutation(changedNames: readonly string[]): void {
    /** Set of mutated field names for O(1) lookup. */
    const changedSet = new Set(changedNames)
    for (const field of this.#fields) {
      /** Target field referenced by `matchField`, if any. */
      const matchTarget =
        field.rules?.matchField === undefined
          ? undefined
          : typeof field.rules.matchField === 'string'
            ? field.rules.matchField
            : field.rules.matchField.field
      /** Field referenced by declarative `when`, if any. */
      const whenField =
        field.when !== undefined && typeof field.when !== 'function' ? field.when.field : undefined
      /** True when this field is directly mutated or depends on a mutated field. */
      const affected =
        changedSet.has(field.name) ||
        (matchTarget !== undefined && changedSet.has(matchTarget)) ||
        (whenField !== undefined && changedSet.has(whenField)) ||
        typeof field.when === 'function'
      if (affected) {
        void this.#runSingleFieldValidation(field)
      }
    }
    this.#commit()
  }

  /**
   * Validates one field synchronously and starts any custom async validator with stale-check
   * cancellation. Returns a promise only when an async validator is launched.
   */
  #runSingleFieldValidation(field: IFormFieldConfig): Promise<void> | undefined {
    this.#cancelFieldAsync(field.name)
    if (!evaluateFormWhen(field.when, this.#values)) {
      this.#setError(field.name, undefined)
      return undefined
    }
    /** Synchronous rule error. */
    const syncErr = validateFieldSync(field, this.#values)
    if (syncErr !== undefined) {
      this.#setError(field.name, syncErr)
      return undefined
    }
    if (!field.rules?.validate) {
      this.#setError(field.name, undefined)
      return undefined
    }

    /** Generation token for this validation run. */
    const gen = ++this.#genCounter
    /** AbortController scoped to this validation run. */
    const controller = new AbortController()
    /** Validator result (sync string/undefined or Promise). */
    const result = field.rules.validate(this.#values[field.name], this.#values, {
      name: field.name,
      signal: controller.signal
    })
    if (!isThenable(result)) {
      this.#setError(
        field.name,
        typeof result === 'string' && result.length > 0 ? result : undefined
      )
      return undefined
    }

    /** Active async validation slot stored for superseding and submit awaiting. */
    const slot: IAsyncValidationSlot = { gen, controller }
    this.#asyncSlots.set(field.name, slot)
    this.#validating = { ...this.#validating, [field.name]: true }
    this.#setError(field.name, undefined)

    /** Tracked completion promise for this async validation run. */
    const task = this.#awaitAsyncValidation(field.name, gen, controller.signal, result)
    slot.promise = task
    return task
  }

  /** Awaits one async field validator and applies its result only when still the latest run. */
  async #awaitAsyncValidation(
    name: string,
    gen: number,
    signal: AbortSignal,
    promise: Promise<string | undefined | null>
  ): Promise<void> {
    try {
      /** Resolved error message, if any. */
      const msg = await promise
      /** Current active slot for this field. */
      const slot = this.#asyncSlots.get(name)
      if (signal.aborted || !slot || slot.gen !== gen) return
      this.#asyncSlots.delete(name)
      this.#clearValidating(name)
      this.#setError(name, typeof msg === 'string' && msg.length > 0 ? msg : undefined)
      this.#commit()
    } catch (error) {
      /** Current active slot for this field. */
      const slot = this.#asyncSlots.get(name)
      if (signal.aborted || !slot || slot.gen !== gen) return
      this.#asyncSlots.delete(name)
      this.#clearValidating(name)
      this.#setError(name, error instanceof Error ? error.message : String(error))
      this.#commit()
    }
  }

  /** Updates or deletes one field error entry. */
  #setError(name: string, message: string | undefined): void {
    /** Next errors map. */
    const next = { ...this.#errors }
    if (message === undefined) delete next[name]
    else next[name] = message
    this.#errors = next
  }

  /** Clears the in-flight validating flag for one field. */
  #clearValidating(name: string): void {
    if (!this.#validating[name]) return
    /** Next validating map. */
    const next = { ...this.#validating }
    delete next[name]
    this.#validating = next
  }

  /** Builds a fresh immutable `IFormSnapshot` in O(n). */
  #buildSnapshot(): IFormSnapshot {
    /** Visible field names in declaration order. */
    const visibleFields: string[] = []
    /** True when no visible field has an active error. */
    let isValid = true
    for (const field of this.#fields) {
      if (!evaluateFormWhen(field.when, this.#values)) continue
      visibleFields.push(field.name)
      if (this.#errors[field.name] !== undefined) isValid = false
    }
    /** True when any field has an in-flight async validator. */
    const isValidating = Object.keys(this.#validating).length > 0
    return {
      fields: this.#fields,
      visibleFields,
      values: this.#values,
      errors: this.#errors,
      touched: this.#touched,
      validating: this.#validating,
      isValid,
      isValidating,
      isSubmitting: this.#isSubmitting,
      submitCount: this.#submitCount
    }
  }

  /** Rebuilds the immutable snapshot and notifies all subscribers. */
  #commit(): void {
    this.#snapshot = this.#buildSnapshot()
    for (const listener of this.#listeners) listener()
  }
}
