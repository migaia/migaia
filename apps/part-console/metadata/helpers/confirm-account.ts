/** Account actions behind the shared confirm dialog: sign a session out, revoke a token. */
import { defineHelper } from '@migaia/part-host'
import { ConfirmKind, type IConfirmRequest, type IConfirmState } from './confirm-kind.ts'
import { accountTenant } from './nav.ts'

/** Account confirm kinds. */
export type IAccountConfirmKind =
  | typeof ConfirmKind.revokeSession
  | typeof ConfirmKind.revokeOtherSessions
  | typeof ConfirmKind.revokeToken

/**
 * Request of account action `kind` on `target` (a session's public id or a token id); `undefined`
 * when a single revoke has no target. Tokens belong to the organization the profile page issues
 * them in.
 */
export function accountRevokeRequest(
  kind: IAccountConfirmKind,
  target: string,
  state: IConfirmState
): IConfirmRequest | undefined {
  if (kind === ConfirmKind.revokeOtherSessions) {
    return { path: '/api/cmd/auth.revokeOtherSessions', payload: {}, done: 'account.othersRevoked' }
  }
  if (target === '') return undefined
  if (kind === ConfirmKind.revokeSession) {
    return {
      path: '/api/cmd/auth.revokeSession',
      payload: { publicId: target },
      done: 'account.sessionRevoked'
    }
  }
  return {
    path: `/api/t/${encodeURIComponent(accountTenant(state.session))}/cmd/auth.revokePersonalToken`,
    payload: { id: target },
    done: 'account.tokenRevoked'
  }
}

export default defineHelper({})
