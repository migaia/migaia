/**
 * Zero-dependency Standard Schema v1 validator, error codes, ARIA builders, branch stripping, and
 * `beforeunload` guard for `plugins/form-mini/runtime.ts`.
 */

/** Registered error-domain name for the `form-mini` plugin runtime. */
export const FORM_MINI_ERROR_SOURCE = 'part.form.mini' as const

/** Semantic error codes thrown by `form-mini`. */
export const FormMiniErrorCode = {
  /** Provided schema does not implement duck-typed Standard Schema v1 (`'~standard'.validate`). */
  INVALID_SCHEMA: 'INVALID_SCHEMA',
  /** Form submission handler threw while processing validated values. */
  SUBMIT_FAILED: 'SUBMIT_FAILED',
  /** `switchBranch` was invoked without a configured `discriminator` field. */
  DISCRIMINATOR_MISSING: 'DISCRIMINATOR_MISSING'
} as const

/** Union of all `form-mini` error codes. */
export type FormMiniErrorCode = keyof typeof FormMiniErrorCode

/** Coded error emitted by `form-mini` preserving any underlying `cause`. */
export type IFormMiniError = Error & {
  readonly source: typeof FORM_MINI_ERROR_SOURCE
  readonly code: FormMiniErrorCode
}

/** Duck-typed Standard Schema v1 issue object (zero external `@standard-schema/spec` import). */
export type IMiniStandardIssue = {
  readonly message: string
  readonly path?: readonly (PropertyKey | { readonly key: PropertyKey })[]
}

/** Duck-typed Standard Schema v1 validation result. */
export type IMiniStandardResult<TOutput = unknown> =
  | { readonly value: TOutput; readonly issues?: undefined }
  | { readonly issues: readonly IMiniStandardIssue[] }

/** Duck-typed Standard Schema v1 contract supported natively by Zod v4, Valibot v1, and ArkType. */
export type IMiniStandardSchema<TOutput = Record<string, unknown>> = {
  readonly '~standard': {
    readonly version: 1
    readonly vendor: string
    readonly validate: (
      value: unknown
    ) => IMiniStandardResult<TOutput> | Promise<IMiniStandardResult<TOutput>>
  }
}

/** Standard ARIA attributes generated for a mini-form input control. */
export type IMiniFieldAria = {
  readonly 'aria-invalid': boolean
  readonly 'aria-describedby'?: string
  readonly 'aria-required'?: boolean
}

/** Flattened validation error entry in `form-mini`. */
export type IMiniErrorEntry = {
  readonly field: string
  readonly message: string
}

/** Live-region props and structured summary produced by `form-mini`. */
export type IMiniErrorSummary = {
  readonly count: number
  readonly firstField?: string
  readonly entries: readonly IMiniErrorEntry[]
  readonly announcement: string
  readonly liveRegionProps: {
    readonly role: 'alert'
    readonly 'aria-live': 'polite'
    readonly 'aria-atomic': true
  }
}

/** Result of running `validateMiniStandardSchema`. */
export type IMiniValidationOutcome<T> =
  | { readonly ok: true; readonly value: T; readonly errors: Readonly<Record<string, string>> }
  | { readonly ok: false; readonly errors: Readonly<Record<string, string>> }

/** Static live-region ARIA attributes reused across snapshots. */
const MINI_LIVE_REGION_PROPS = {
  role: 'alert',
  'aria-live': 'polite',
  'aria-atomic': true
} as const

/** Creates a coded `part.form.mini` error preserving optional `cause`. */
export function createFormMiniError(
  code: FormMiniErrorCode,
  message: string,
  cause?: unknown
): IFormMiniError {
  /** Native Error retaining optional cause chain. */
  const error = cause === undefined ? new Error(message) : new Error(message, { cause })
  return Object.assign(error, { source: FORM_MINI_ERROR_SOURCE, code })
}

/** True when `value` duck-types Standard Schema v1 (`'~standard'.validate`). */
export function isMiniStandardSchema(value: unknown): value is IMiniStandardSchema {
  if (typeof value !== 'object' || value === null || !('~standard' in value)) return false
  /** Standard Schema descriptor object. */
  const std = (value as { readonly '~standard'?: unknown })['~standard']
  if (typeof std !== 'object' || std === null) return false
  return typeof (std as { readonly validate?: unknown }).validate === 'function'
}

/** Converts a Standard Schema issue `path` array into a dot-separated field key. */
function issuePathToField(path: IMiniStandardIssue['path']): string {
  if (path === undefined || path.length === 0) return '_root'
  /** Normalized string path segments. */
  const parts: string[] = []
  for (const segment of path) {
    if (typeof segment === 'object' && segment !== null && 'key' in segment) {
      parts.push(String(segment.key))
    } else {
      parts.push(String(segment))
    }
  }
  return parts.join('.')
}

/** Converts a list of Standard Schema issues into a first-error-per-field map in O(n). */
function issuesToErrorMap(issues: readonly IMiniStandardIssue[]): Readonly<Record<string, string>> {
  /** Map from dot-path field key to first error message. */
  const errors: Record<string, string> = {}
  for (const issue of issues) {
    /** Normalized field path key. */
    const field = issuePathToField(issue.path)
    if (!(field in errors)) errors[field] = issue.message
  }
  return errors
}

/**
 * Validates `values` against a duck-typed Standard Schema v1 schema (supports sync and async
 * validators).
 */
export async function validateMiniStandardSchema<T extends Readonly<Record<string, unknown>>>(
  schema: IMiniStandardSchema<T> | IMiniStandardSchema<Record<string, unknown>>,
  values: T
): Promise<IMiniValidationOutcome<T>> {
  if (!isMiniStandardSchema(schema)) {
    throw createFormMiniError(
      FormMiniErrorCode.INVALID_SCHEMA,
      'form-mini requires a Standard Schema v1 schema exposing "~standard.validate"'
    )
  }
  /** Validation result returned synchronously or asynchronously by the schema. */
  const result = await schema['~standard'].validate(values)
  if (result.issues !== undefined && result.issues.length > 0) {
    return { ok: false, errors: issuesToErrorMap(result.issues) }
  }
  return {
    ok: true,
    value: (result as { readonly value: T }).value,
    errors: {}
  }
}

/** Builds deterministic error element id for `aria-describedby`. */
export function miniErrorElementId(formId: string, field: string): string {
  return `${formId}-${field}-error`
}

/**
 * Computes ARIA attributes (`aria-invalid`, `aria-describedby`, `aria-required`) for one mini-form
 * field.
 */
export function buildMiniFieldAria(
  formId: string,
  field: string,
  hasError: boolean,
  required?: boolean,
  describedBy?: string
): IMiniFieldAria {
  /** Error element id included when invalid. */
  const errorId = hasError ? miniErrorElementId(formId, field) : undefined
  /** Combined `aria-describedby` attribute value. */
  const ids = describedBy && errorId ? `${describedBy} ${errorId}` : (errorId ?? describedBy)
  return {
    'aria-invalid': hasError,
    ...(ids !== undefined ? { 'aria-describedby': ids } : {}),
    ...(required === true ? { 'aria-required': true } : {})
  }
}

/** Builds a live-region error summary from a flat `field -> message` error map in O(n). */
export function buildMiniErrorSummary(errors: Readonly<Record<string, string>>): IMiniErrorSummary {
  /** Ordered error entries. */
  const entries: IMiniErrorEntry[] = []
  /** Readable error fragments for the live announcement. */
  const parts: string[] = []
  for (const [field, message] of Object.entries(errors)) {
    entries.push({ field, message })
    parts.push(`${field}: ${message}`)
  }
  if (entries.length === 0) {
    return { count: 0, entries, announcement: '', liveRegionProps: MINI_LIVE_REGION_PROPS }
  }
  /** Pluralized validation noun. */
  const noun = entries.length === 1 ? 'validation error' : 'validation errors'
  return {
    count: entries.length,
    firstField: entries[0].field,
    entries,
    announcement: `${entries.length} ${noun}: ${parts.join('; ')}`,
    liveRegionProps: MINI_LIVE_REGION_PROPS
  }
}

/** Collects inactive branch field names in O(n) excluding any field shared with `activeBranch`. */
export function collectMiniInactiveBranches(
  branchFields: Readonly<Record<string, readonly string[]>>,
  activeBranch: string
): readonly string[] {
  /** Fields owned by the active branch. */
  const activeSet = new Set<string>(branchFields[activeBranch] ?? [])
  /** Deduplication set for inactive fields. */
  const seen = new Set<string>()
  /** Ordered inactive branch field list. */
  const out: string[] = []
  for (const [branch, fields] of Object.entries(branchFields)) {
    if (branch === activeBranch) continue
    for (const field of fields) {
      if (activeSet.has(field) || seen.has(field)) continue
      seen.add(field)
      out.push(field)
    }
  }
  return out
}

/**
 * Returns a shallow copy of `values` stripped of inactive discriminated-union branch fields in
 * O(n).
 */
export function stripMiniInactiveBranches<T extends Readonly<Record<string, unknown>>>(
  values: T,
  discriminator: string | undefined,
  branchFields: Readonly<Record<string, readonly string[]>> | undefined
): T {
  if (discriminator === undefined || branchFields === undefined) return values
  /** Active branch discriminator value. */
  const activeBranch = values[discriminator]
  if (typeof activeBranch !== 'string') return values
  /** Inactive fields to strip. */
  const inactive = collectMiniInactiveBranches(branchFields, activeBranch)
  if (inactive.length === 0) return values
  /** Lookup set for O(1) exclusion. */
  const dropSet = new Set<string>(inactive)
  /** Clean output object. */
  const cleaned: Record<string, unknown> = {}
  for (const [key, val] of Object.entries(values)) {
    if (!dropSet.has(key)) cleaned[key] = val
  }
  return cleaned as T
}

/** Focuses the first invalid DOM input inside `rootEl` (or `document`) when running in a browser. */
export function focusMiniDomField(
  rootEl: Element | null | undefined,
  formId: string,
  field: string
): boolean {
  /** Search scope element or global document. */
  const scope: ParentNode | undefined =
    rootEl ?? (typeof document !== 'undefined' ? document : undefined)
  if (scope === undefined) return false
  /** Escaped field name for CSS attribute selector. */
  const escaped = field.replace(/["\\]/g, '\\$&')
  /** Matching DOM control element. */
  const target =
    scope.querySelector(`[name="${escaped}"]`) ??
    scope.querySelector(`#${`${formId}-${field}`.replace(/[^a-zA-Z0-9_-]/g, '\\$&')}`)
  if (target !== null && typeof (target as HTMLElement).focus === 'function') {
    ;(target as HTMLElement).focus()
    return true
  }
  return false
}

/** Manages browser `beforeunload` prompting while `#dirty` is true. */
export class MiniLeavePromptGuard {
  /** Dirty state flag consulted by the `beforeunload` handler. */
  #dirty = false
  /** Leave prompt message text. */
  #message = 'You have unsaved changes.'
  /** Whether the `window` event listener is currently attached. */
  #attached = false

  /** Listener registered on `window` `beforeunload`. */
  readonly #onBeforeUnload = (event: BeforeUnloadEvent): string | undefined => {
    if (!this.#dirty) return undefined
    event.preventDefault()
    event.returnValue = this.#message
    return this.#message
  }

  /** Syncs current dirty state without notifying React subscribers. */
  setDirty(dirty: boolean): void {
    this.#dirty = dirty
  }

  /** Attaches the `beforeunload` listener in browser environments. */
  attach(message?: string): void {
    if (message !== undefined) this.#message = message
    if (this.#attached || typeof window === 'undefined') return
    window.addEventListener('beforeunload', this.#onBeforeUnload)
    this.#attached = true
  }

  /** Detaches the `beforeunload` listener. */
  detach(): void {
    if (!this.#attached || typeof window === 'undefined') return
    window.removeEventListener('beforeunload', this.#onBeforeUnload)
    this.#attached = false
  }
}
