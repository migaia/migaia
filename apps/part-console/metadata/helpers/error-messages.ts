/**
 * Declared helper unit (`defineHelper`): maps registered service and console error codes to
 * localized messages from `messages/console.ts`. A code without console text shows the service's
 * fallback message (`TS-Error-Message`, which the catalog resource copies into `error.message`);
 * only a failure with neither shows the generic text with its code.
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

/** Service codes effects branch on, beyond showing their text. */
export const ServiceCode = {
  /** Request without a signed-in user. */
  authRequired: 'AUTH_REQUIRED',
  /** Password reset link that is unknown, used or expired. */
  resetLinkInvalid: 'RESET_LINK_INVALID',
  /** Input the service refused; effects whose only field is known show it on that field. */
  inputInvalid: 'COMMAND_INPUT_INVALID'
} as const

/**
 * Console text keys of the codes the service and the console relay send, of the network failure the
 * catalog resource reports, and of HTTP statuses for an answer that names no code.
 */
const ERROR_CODE_KEYS: Readonly<Record<string, IConsoleMessageKey>> = {
  CREDENTIALS_INVALID: 'err.invalidCredentials',
  LOGIN_LOCKED: 'err.accountLocked',
  [ServiceCode.authRequired]: 'err.unauthorized',
  AUTH_FORBIDDEN: 'err.forbidden',
  EMAIL_TAKEN: 'err.emailTaken',
  [ServiceCode.resetLinkInvalid]: 'err.tokenInvalid',
  INVITE_INVALID: 'err.tokenInvalid',
  EMAIL_CHANGE_LINK_INVALID: 'err.tokenInvalid',
  WORKSPACE_EXISTS: 'err.workspaceExists',
  PROJECT_EXISTS: 'err.projectExists',
  SCOPE_NOT_FOUND: 'err.scopeNotFound',
  [ServiceCode.inputInvalid]: 'err.inputInvalid',
  TENANT_NOT_EMPTY: 'err.tenantNotEmpty',
  TENANT_PERSONAL: 'err.tenantPersonal',
  BUILD_FAILED: 'err.buildFailed',
  RATE_LIMITED: 'err.rateLimited',
  CONSOLE_ORIGIN_REJECTED: 'err.forbidden',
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
 * Text of a failed `res` in `locale`, or `undefined` when `res` succeeded. Order: console text of
 * the code; the fallback message of a code the console does not know; console text of the HTTP
 * status when there is no code; the generic text naming the code.
 */
export function localizeCatalogError(
  res: ICatalogErrorEnvelope | undefined,
  locale: string
): string | undefined {
  if (res === undefined) return tConsole(locale, 'err.network')
  if (res.ok !== false && res.error === undefined) return undefined
  /** Code the failure names; empty when it names none. */
  const code = String(res.error?.code ?? res.code ?? '')
    .trim()
    .toUpperCase()
  /** Console text key of the code, or of the status when there is no code. */
  const key =
    code !== ''
      ? ERROR_CODE_KEYS[code]
      : res.status
        ? ERROR_CODE_KEYS[`HTTP_${res.status}`]
        : undefined
  if (key !== undefined) return tConsole(locale, key)
  /** Fallback message of the service. */
  const message = (res.error?.message ?? '').trim()
  if (code !== '' && message !== '') return message
  /** Code named by the generic text. */
  const displayCode = code !== '' ? code : 'UNKNOWN_ERROR'
  return formatMessage(tConsole(locale, 'err.genericWithCode'), { code: displayCode })
}

export default defineHelper({})
