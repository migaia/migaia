/** Console texts of refusals about sign-in, members and organizations (`<= 80` lines). */
import { defineHelper } from '@migaia/part-host'
import type { IConsoleMessageKey } from '../messages/console.ts'

/** Console text key of each service code about accounts, members and organizations. */
export const ACCOUNT_ERROR_KEYS: Readonly<Record<string, IConsoleMessageKey>> = {
  CREDENTIALS_INVALID: 'err.invalidCredentials',
  LOGIN_LOCKED: 'err.accountLocked',
  AUTH_REQUIRED: 'err.unauthorized',
  AUTH_FORBIDDEN: 'err.forbidden',
  COMMAND_AGENT_FORBIDDEN: 'err.forbidden',
  PROVENANCE_FORBIDDEN: 'err.forbidden',
  ORIGIN_REJECTED: 'err.forbidden',
  CONSOLE_ORIGIN_REJECTED: 'err.forbidden',
  EMAIL_TAKEN: 'err.emailTaken',
  RESET_LINK_INVALID: 'err.tokenInvalid',
  INVITE_INVALID: 'err.tokenInvalid',
  EMAIL_CHANGE_LINK_INVALID: 'err.tokenInvalid',
  TICKET_INVALID: 'err.tokenInvalid',
  INVITE_EMAIL_MISMATCH: 'err.inviteEmailMismatch',
  INVITE_PENDING: 'err.invitePending',
  MEMBER_EXISTS: 'err.memberExists',
  MEMBER_NOT_FOUND: 'err.memberNotFound',
  LAST_OWNER: 'err.lastOwner',
  AVATAR_INVALID: 'err.avatarInvalid',
  MAILER_UNAVAILABLE: 'err.mailerUnavailable',
  LINK_CODE_EXPIRED: 'err.tokenInvalid',
  LINK_CODE_CONSUMED: 'err.linkCodeConsumed',
  TENANT_NOT_EMPTY: 'err.tenantNotEmpty',
  WORKSPACE_NOT_EMPTY: 'err.workspaceNotEmpty',
  TENANT_PERSONAL: 'err.tenantPersonal',
  WORKSPACE_EXISTS: 'err.workspaceExists',
  WORKSPACE_DELETED: 'err.workspaceDeleted',
  SCOPE_NOT_FOUND: 'err.scopeNotFound',
  RATE_LIMITED: 'err.rateLimited'
}

export default defineHelper({})
