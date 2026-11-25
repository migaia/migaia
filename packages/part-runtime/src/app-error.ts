/**
 * Application error code runtime (`framework/core/app-error.ts`, D12 / core R14): Owns `AppError`,
 * typed `createErrorRaiser(source, codes)` for `errors/<id>.ts` units, and
 * `createMergedErrorRaiser` backing `ctx.raise(code, opts)` in effects.
 */
import type { IAppErrorSeverity, IErrorCodeSpec } from './types.ts'

/** Optional parameters passed when raising a declared application error. */
export type IAppErrorRaiseOptions = {
  readonly cause?: unknown
  readonly params?: Readonly<Record<string, unknown>>
}

/** Function signature of a typed application error raiser that always throws `AppError`. */
export type IErrorRaiser<Code extends string = string> = (
  code: Code,
  opts?: IAppErrorRaiseOptions
) => never

/** One catalog entry passed into `createMergedErrorRaiser`. */
export type IErrorCatalogEntry = {
  readonly source: string
  readonly codes: Readonly<Record<string, IErrorCodeSpec>>
}

/** Construction payload for `AppError`. */
export type IAppErrorInit = {
  readonly source: string
  readonly code: string
  readonly messageKey: string
  readonly severity: IAppErrorSeverity
  readonly report: boolean
  readonly cause?: unknown
  readonly params?: Readonly<Record<string, unknown>>
}

/**
 * Structured application error thrown by `createErrorRaiser` / `ctx.raise`. Preserves native
 * `Error` prototype, `cause` chain, `source`, `code`, `messageKey`, `severity`, and `report`.
 */
export class AppError extends Error {
  /** Registered domain source declared in `defineErrors({ source, codes })`. */
  readonly source: string
  /** Semantic application error code string. */
  readonly code: string
  /** I18n message key declared for this error code. */
  readonly messageKey: string
  /** Declared severity level (`info`, `warning`, `error`, or `fatal`). */
  readonly severity: IAppErrorSeverity
  /** Whether the error is flagged for reporting. */
  readonly report: boolean
  /** Optional interpolation parameters forwarded to i18n formatting. */
  readonly params?: Readonly<Record<string, unknown>>

  /** Creates an `AppError` preserving any underlying `cause`. */
  constructor(init: IAppErrorInit) {
    super(init.messageKey, init.cause === undefined ? undefined : { cause: init.cause })
    this.name = 'AppError'
    this.source = init.source
    this.code = init.code
    this.messageKey = init.messageKey
    this.severity = init.severity
    this.report = init.report
    if (init.params !== undefined) this.params = init.params
  }
}

/** Type guard returning true when `value` is an `AppError` instance. */
export function isAppError(value: unknown): value is AppError {
  return value instanceof AppError
}

/** Throws a constructed `AppError` from resolved catalog metadata. */
function throwAppError(
  source: string,
  code: string,
  spec: IErrorCodeSpec | undefined,
  opts: IAppErrorRaiseOptions | undefined
): never {
  throw new AppError({
    source,
    code,
    messageKey: spec?.message ?? code,
    severity: spec?.severity ?? 'error',
    report: spec?.report ?? true,
    cause: opts?.cause,
    params: opts?.params
  })
}

/**
 * Creates a typed `raise(code, opts?)` function for one `errors/<id>.ts` unit. Every thrown error
 * is an `AppError` carrying `source`, `code`, `messageKey`, `severity`, `report`, and `cause`.
 */
export function createErrorRaiser<Codes extends Readonly<Record<string, IErrorCodeSpec>>>(
  source: string,
  codes: Codes
): IErrorRaiser<keyof Codes & string> {
  return (code: keyof Codes & string, opts?: IAppErrorRaiseOptions): never =>
    throwAppError(source, code, codes[code], opts)
}

/**
 * Builds an O(1) lookup raiser across all project `errors/*.ts` catalogs for `ctx.raise(code,
 * opts)`.
 */
export function createMergedErrorRaiser(
  catalogs: readonly IErrorCatalogEntry[]
): IErrorRaiser<string> {
  /** Pre-indexed map from error code -> owning `{ source, spec }` for O(1) lookup. */
  const index = new Map<string, { readonly source: string; readonly spec: IErrorCodeSpec }>()
  for (const catalog of catalogs) {
    for (const [code, spec] of Object.entries(catalog.codes)) {
      index.set(code, { source: catalog.source, spec })
    }
  }
  return (code: string, opts?: IAppErrorRaiseOptions): never => {
    /** Catalog entry resolved for `code`, if declared. */
    const found = index.get(code)
    return throwAppError(found?.source ?? 'app', code, found?.spec, opts)
  }
}
