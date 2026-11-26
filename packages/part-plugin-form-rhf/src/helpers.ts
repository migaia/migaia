/**
 * Pure helpers, error codes, ARIA builders, branch stripping, and `beforeunload` guard for
 * `plugins/form-rhf/runtime.ts` (zero React hooks, zero components).
 */
import type { IStandardSchemaV1 } from '@migaia/part-runtime'

/** Registered error-domain name for the `form-rhf` plugin runtime. */
export const FORM_RHF_ERROR_SOURCE = 'part.form.rhf' as const

/** Semantic error codes thrown by `form-rhf`. */
export const FormRhfErrorCode = {
  /** Provided schema does not implement Standard Schema v1 (`'~standard'.validate`). */
  INVALID_SCHEMA: 'INVALID_SCHEMA',
  /** Form submission handler threw while processing validated values. */
  SUBMIT_FAILED: 'SUBMIT_FAILED',
  /** `switchBranch` was invoked without a configured `discriminator` field. */
  DISCRIMINATOR_MISSING: 'DISCRIMINATOR_MISSING'
} as const

/** Union of all `form-rhf` error codes. */
export type FormRhfErrorCode = keyof typeof FormRhfErrorCode

/** Coded error emitted by `form-rhf` preserving any underlying `cause`. */
export type IFormRhfError = Error & {
  readonly source: typeof FORM_RHF_ERROR_SOURCE
  readonly code: FormRhfErrorCode
}

/** Standard ARIA attributes generated for a form input control. */
export type IRhfFieldAria = {
  readonly 'aria-invalid': boolean
  readonly 'aria-describedby'?: string
  readonly 'aria-required'?: boolean
}

/** Single flattened validation error entry extracted from RHF `FieldErrors`. */
export type IRhfErrorEntry = {
  readonly field: string
  readonly message: string
}

/** Live-region props and structured summary produced after failed validation/submit. */
export type IRhfErrorSummary = {
  readonly count: number
  readonly firstField?: string
  readonly entries: readonly IRhfErrorEntry[]
  readonly announcement: string
  readonly liveRegionProps: {
    readonly role: 'alert'
    readonly 'aria-live': 'polite'
    readonly 'aria-atomic': true
  }
}

/** Confirm-button linkage state derived from form validity, dirty, and submitting flags. */
export type IRhfSubmitLinkage = {
  readonly valid: boolean
  readonly submitting: boolean
  readonly dirty: boolean
  readonly canSubmit: boolean
  readonly disabledReason?: string
  readonly ariaDisabled: boolean
}

/** Formats a typed field value into an input display string. */
export type IRhfFieldFormatter = (value: unknown) => string

/** Parses a raw input string into a typed field value. */
export type IRhfFieldParser = (raw: string) => unknown

/** Per-control metadata registered by `useRhfFormController` and read by `useRhfField`. */
export type IRhfControlMeta = {
  readonly formId: string
  readonly formatters: Readonly<Record<string, IRhfFieldFormatter>>
  readonly parsers: Readonly<Record<string, IRhfFieldParser>>
  readonly dependencies: Readonly<Record<string, readonly string[]>>
  readonly requiredFields: ReadonlySet<string>
  readonly trigger: (names: readonly string[]) => Promise<boolean>
}

/** WeakMap linking each RHF `control` object to its controller-level metadata without leaks. */
export const rhfControlMetaRegistry = new WeakMap<object, IRhfControlMeta>()

/** Static live-region ARIA attributes reused on every error summary snapshot. */
const LIVE_REGION_PROPS = {
  role: 'alert',
  'aria-live': 'polite',
  'aria-atomic': true
} as const

/** Creates a coded `part.form.rhf` error preserving optional `cause`. */
export function createFormRhfError(
  code: FormRhfErrorCode,
  message: string,
  cause?: unknown
): IFormRhfError {
  /** Native Error instance retaining optional cause chain. */
  const error = cause === undefined ? new Error(message) : new Error(message, { cause })
  return Object.assign(error, { source: FORM_RHF_ERROR_SOURCE, code })
}

/** True when `value` conforms to Standard Schema v1 (`'~standard'.validate`). */
export function isStandardSchemaV1(value: unknown): value is IStandardSchemaV1 {
  if (typeof value !== 'object' || value === null || !('~standard' in value)) return false
  /** Standard Schema namespace object on `value`. */
  const std = (value as { readonly '~standard'?: unknown })['~standard']
  if (typeof std !== 'object' || std === null) return false
  return typeof (std as { readonly validate?: unknown }).validate === 'function'
}

/** Builds the deterministic error element id used by `aria-describedby`. */
export function rhfErrorElementId(formId: string, name: string): string {
  return `${formId}-${name}-error`
}

/** Computes ARIA attributes (`aria-invalid`, `aria-describedby`, `aria-required`) for one field. */
export function buildRhfFieldAria(
  formId: string,
  name: string,
  hasError: boolean,
  required?: boolean,
  describedBy?: string
): IRhfFieldAria {
  /** Error element id included only while the field is invalid. */
  const errorId = hasError ? rhfErrorElementId(formId, name) : undefined
  /** Combined `aria-describedby` token list (hint + error id). */
  const ids = describedBy && errorId ? `${describedBy} ${errorId}` : (errorId ?? describedBy)
  return {
    'aria-invalid': hasError,
    ...(ids !== undefined ? { 'aria-describedby': ids } : {}),
    ...(required === true ? { 'aria-required': true } : {})
  }
}

/** Recursively walks a nested RHF `FieldErrors` tree once per node (O(n)) into flat entries. */
function walkRhfErrors(
  node: unknown,
  prefix: string,
  visited: WeakSet<object>,
  out: IRhfErrorEntry[]
): void {
  if (typeof node !== 'object' || node === null) return
  if (visited.has(node)) return
  visited.add(node)
  /** Candidate RHF `FieldError` view. */
  const rec = node as Record<string, unknown>
  if (typeof rec.message === 'string' && rec.message.length > 0 && prefix.length > 0) {
    out.push({ field: prefix, message: rec.message })
    return
  }
  for (const [key, child] of Object.entries(rec)) {
    if (key === 'ref' || key === 'types' || key === 'type') continue
    /** Dot-joined path for nested objects or array indices. */
    const nextPath = prefix.length > 0 ? `${prefix}.${key}` : key
    walkRhfErrors(child, nextPath, visited, out)
  }
}

/** Flattens RHF `FieldErrors` into a deterministic O(n) error list. */
export function collectRhfErrors(
  errors: Readonly<Record<string, unknown>>
): readonly IRhfErrorEntry[] {
  /** Flattened leaf field error entries. */
  const out: IRhfErrorEntry[] = []
  walkRhfErrors(errors, '', new WeakSet<object>(), out)
  return out
}

/** Builds a live-region announcement and first-invalid field reference from RHF `FieldErrors`. */
export function buildRhfErrorSummary(errors: Readonly<Record<string, unknown>>): IRhfErrorSummary {
  /** Flattened field errors in traversal order. */
  const entries = collectRhfErrors(errors)
  /** Total invalid field count. */
  const count = entries.length
  if (count === 0) {
    return { count: 0, entries, announcement: '', liveRegionProps: LIVE_REGION_PROPS }
  }
  /** Pluralized validation heading. */
  const noun = count === 1 ? 'validation error' : 'validation errors'
  /** Readable error fragments joined into one live announcement. */
  const parts: string[] = []
  for (const entry of entries) parts.push(`${entry.field}: ${entry.message}`)
  return {
    count,
    firstField: entries[0].field,
    entries,
    announcement: `${count} ${noun}: ${parts.join('; ')}`,
    liveRegionProps: LIVE_REGION_PROPS
  }
}

/** Computes confirm-button linkage state (`canSubmit`, `disabledReason`, `ariaDisabled`). */
export function computeRhfSubmitLinkage(params: {
  readonly valid: boolean
  readonly submitting: boolean
  readonly dirty: boolean
  readonly errorCount: number
  readonly requireDirty?: boolean
}): IRhfSubmitLinkage {
  /** Human-readable reason preventing submission, or `undefined` when submittable. */
  let disabledReason: string | undefined
  if (params.submitting) {
    disabledReason = 'Submitting form'
  } else if (!params.valid || params.errorCount > 0) {
    disabledReason =
      params.errorCount > 0
        ? `${params.errorCount} validation error(s) remaining`
        : 'Form has validation errors'
  } else if (params.requireDirty === true && !params.dirty) {
    disabledReason = 'No unsaved changes'
  }
  /** True only when no blocking condition applies. */
  const canSubmit = disabledReason === undefined
  return {
    valid: params.valid && params.errorCount === 0,
    submitting: params.submitting,
    dirty: params.dirty,
    canSubmit,
    ...(disabledReason !== undefined ? { disabledReason } : {}),
    ariaDisabled: !canSubmit
  }
}

/** Collects inactive branch field names in O(n) excluding any field shared with `activeBranch`. */
export function collectInactiveBranchFields(
  branchFields: Readonly<Record<string, readonly string[]>>,
  activeBranch: string
): readonly string[] {
  /** Fields belonging to the newly selected branch. */
  const activeSet = new Set<string>(branchFields[activeBranch] ?? [])
  /** Deduplicated inactive fields to unregister or strip. */
  const seen = new Set<string>()
  /** Ordered list of inactive branch fields. */
  const inactive: string[] = []
  for (const [branch, fields] of Object.entries(branchFields)) {
    if (branch === activeBranch) continue
    for (const field of fields) {
      if (activeSet.has(field) || seen.has(field)) continue
      seen.add(field)
      inactive.push(field)
    }
  }
  return inactive
}

/**
 * Returns a shallow copy of `values` with all inactive discriminated-union branch fields removed in
 * O(n).
 */
export function stripInactiveBranchFields<T extends Readonly<Record<string, unknown>>>(
  values: T,
  discriminator: string | undefined,
  branchFields: Readonly<Record<string, readonly string[]>> | undefined
): T {
  if (discriminator === undefined || branchFields === undefined) return values
  /** Active branch key read from `values[discriminator]`. */
  const rawBranch = values[discriminator]
  if (typeof rawBranch !== 'string') return values
  /** Fields belonging strictly to inactive branches. */
  const inactive = collectInactiveBranchFields(branchFields, rawBranch)
  if (inactive.length === 0) return values
  /** Lookup set for O(1) field exclusion. */
  const dropSet = new Set<string>(inactive)
  /** Clean output object free of stale branch keys. */
  const cleaned: Record<string, unknown> = {}
  for (const [key, val] of Object.entries(values)) {
    if (!dropSet.has(key)) cleaned[key] = val
  }
  return cleaned as T
}

/** Attempts to focus the DOM element corresponding to `fieldName` inside `rootEl` (or `document`). */
export function focusInvalidDomField(
  rootEl: Element | null | undefined,
  formId: string,
  fieldName: string
): boolean {
  /** Search scope element or global document when available. */
  const scope: ParentNode | undefined =
    rootEl ?? (typeof document !== 'undefined' ? document : undefined)
  if (scope === undefined) return false
  /** Escaped attribute value for safe CSS selector lookup. */
  const escaped = fieldName.replace(/["\\]/g, '\\$&')
  /** Candidate DOM control matching `name` or `<formId>-<name>`. */
  const target =
    scope.querySelector(`[name="${escaped}"]`) ??
    scope.querySelector(`#${`${formId}-${fieldName}`.replace(/[^a-zA-Z0-9_-]/g, '\\$&')}`)
  if (target !== null && typeof (target as HTMLElement).focus === 'function') {
    ;(target as HTMLElement).focus()
    return true
  }
  return false
}

/** Owns a browser `beforeunload` listener triggered only while `#dirty` is true. */
export class BeforeUnloadGuard {
  /** Latest dirty flag updated without re-rendering the form owner. */
  #dirty = false
  /** Prompt message exposed on `BeforeUnloadEvent.returnValue`. */
  #message = 'You have unsaved changes.'
  /** Whether `#onBeforeUnload` is currently registered on `window`. */
  #attached = false

  /** Listener registered on `window` `beforeunload` events. */
  readonly #onBeforeUnload = (event: BeforeUnloadEvent): string | undefined => {
    if (!this.#dirty) return undefined
    event.preventDefault()
    event.returnValue = this.#message
    return this.#message
  }

  /** Updates the dirty flag consulted by `#onBeforeUnload`. */
  setDirty(dirty: boolean): void {
    this.#dirty = dirty
  }

  /** Attaches the `beforeunload` listener when running in a browser environment. */
  attach(message?: string): void {
    if (message !== undefined) this.#message = message
    if (this.#attached || typeof window === 'undefined') return
    window.addEventListener('beforeunload', this.#onBeforeUnload)
    this.#attached = true
  }

  /** Detaches the `beforeunload` listener if currently attached. */
  detach(): void {
    if (!this.#attached || typeof window === 'undefined') return
    window.removeEventListener('beforeunload', this.#onBeforeUnload)
    this.#attached = false
  }
}
