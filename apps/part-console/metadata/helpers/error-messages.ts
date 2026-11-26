/**
 * Declared helper unit (`defineHelper`): maps registered catalog and console error codes to
 * localized messages from `messages/console.ts` via `@migaia/part-runtime`'s `resolveErrorMessage`
 * so raw server strings never leak into the UI and zero hardcoded locale tables exist in app code.
 */
import { defineHelper } from '@migaia/part-host'
import { formatMessage } from '@migaia/part-runtime'
import { tConsole, type IConsoleMessageKey } from '../messages/console.ts'

/** Structured error shape returned by catalog or console relay responses. */
export type ICatalogErrorEnvelope = {
  readonly ok?: boolean
  readonly status?: number
  readonly error?: { readonly code?: string; readonly message?: string }
  readonly code?: string
}

/** Maps registered error codes (and HTTP status codes) to keys in `messages/console.ts`. */
const ERROR_CODE_KEYS: Readonly<Record<string, IConsoleMessageKey>> = {
  AUTH_INVALID_CREDENTIALS: 'err.invalidCredentials',
  INVALID_CREDENTIALS: 'err.invalidCredentials',
  AUTH_ACCOUNT_LOCKED: 'err.accountLocked',
  AUTH_FORBIDDEN: 'err.forbidden',
  FORBIDDEN: 'err.forbidden',
  AUTH_UNAUTHORIZED: 'err.unauthorized',
  AUTH_SESSION_EXPIRED: 'err.unauthorized',
  AUTH_EMAIL_TAKEN: 'err.emailTaken',
  AUTH_TOKEN_INVALID: 'err.tokenInvalid',
  AUTH_WEAK_PASSWORD: 'err.weakPassword',
  ORG_WORKSPACE_EXISTS: 'err.workspaceExists',
  ORG_PROJECT_EXISTS: 'err.projectExists',
  ORG_SLUG_TAKEN: 'err.slugTaken',
  ORG_NOT_FOUND: 'err.notFound',
  SCOPE_NOT_FOUND: 'err.scopeNotFound',
  BUILD_FAILED: 'err.buildFailed',
  CONSOLE_UPSTREAM_UNAVAILABLE: 'err.upstreamUnavailable',
  NETWORK_ERROR: 'err.network',
  HTTP_401: 'err.http401',
  HTTP_403: 'err.forbidden',
  HTTP_404: 'err.notFound',
  HTTP_409: 'err.conflict',
  HTTP_429: 'err.rateLimited',
  HTTP_500: 'err.serverError',
  HTTP_502: 'err.upstreamUnavailable'
}

/**
 * Returns a localized server error message when `res` failed, or `undefined` when `res` succeeded.
 */
export function localizeCatalogError(
  res: ICatalogErrorEnvelope | undefined,
  locale: string
): string | undefined {
  if (res === undefined) return tConsole(locale, 'err.network')
  if (res.ok !== false && res.error === undefined) return undefined
  const rawCode = String(res.error?.code ?? res.code ?? (res.status ? `HTTP_${res.status}` : ''))
    .trim()
    .toUpperCase()
  const key = ERROR_CODE_KEYS[rawCode] ?? (res.status ? ERROR_CODE_KEYS[`HTTP_${res.status}`] : undefined)
  if (key !== undefined) return tConsole(locale, key)
  const displayCode = rawCode !== '' ? rawCode : 'UNKNOWN_ERROR'
  return formatMessage(tConsole(locale, 'err.genericWithCode'), { code: displayCode })
}

export default defineHelper({})
