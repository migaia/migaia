/** Destructive console actions behind the shared confirm dialog: what each one sends. */
import { defineHelper } from '@migaia/part-host'
import { projectCoords, workspaceCommandPath } from './action-utils.ts'
import { accountRevokeRequest } from './confirm-account.ts'
import { deliveryRequest } from './confirm-delivery.ts'
import { ConfirmKind, type IConfirmRequest, type IConfirmState } from './confirm-kind.ts'
import { govTarget } from './gov-target.ts'
import type { IConsoleMessageKey } from '../messages/console.ts'

/** Organization-level command `name` with `payload`, toasting `done` on success. */
function tenantRequest(
  state: IConfirmState,
  name: string,
  payload: Readonly<Record<string, unknown>>,
  done: IConsoleMessageKey
): IConfirmRequest {
  return {
    path: `/api/t/${encodeURIComponent(projectCoords(state.session).tenant)}/cmd/${name}`,
    payload,
    done
  }
}

/** Grant revocation request from the grant dialog's choice; `undefined` when nothing is chosen. */
function revokeRequest(state: IConfirmState): IConfirmRequest | undefined {
  /** Member principal. */
  const principal = String(state.ui.selectedMemberId ?? '')
  /** Workspace id. */
  const ws = String(state.ui.grantWorkspaceId ?? '').trim()
  if (principal === '' || ws === '') return undefined
  return {
    path: workspaceCommandPath(
      { tenant: projectCoords(state.session).tenant, workspace: ws },
      'org.revoke'
    ),
    payload: {
      principal,
      scope: { workspace: ws },
      access: String(state.ui.grantAccess ?? 'write')
    },
    done: 'member.grantRevoked'
  }
}

/** Governance delete request for `kind:id` key `target`; `undefined` for a malformed key. */
function deleteAssetRequest(state: IConfirmState, target: string): IConfirmRequest | undefined {
  /** Key parts. */
  const [kind, id] = target.split(':')
  if (!kind || !id) return undefined
  return {
    ...tenantRequest(
      state,
      'governance.delete',
      { kind, id, ...govTarget(String(state.ui.confirmScope || 'org'), state.session) },
      'gov.deletedToast'
    )
  }
}

/** Request of the open confirm, or `undefined` when it has nothing to act on. */
export function confirmRequest(
  kind: ConfirmKind,
  state: IConfirmState
): IConfirmRequest | undefined {
  /** What the confirm is about. */
  const target = String(state.ui.confirmTarget ?? '')
  switch (kind) {
    case ConfirmKind.removeMember:
      return target === ''
        ? undefined
        : tenantRequest(state, 'org.removeMember', { principal: target }, 'member.removed')
    case ConfirmKind.revokeInvite:
      return target === ''
        ? undefined
        : tenantRequest(state, 'org.revokeInvite', { invite: target }, 'member.inviteRevoked')
    case ConfirmKind.revokeGrant:
      return revokeRequest(state)
    case ConfirmKind.deleteAsset:
      return deleteAssetRequest(state, target)
    case ConfirmKind.promote:
    case ConfirmKind.rollback:
      return deliveryRequest(kind, state)
    case ConfirmKind.revokeSession:
    case ConfirmKind.revokeOtherSessions:
    case ConfirmKind.revokeToken:
      return accountRevokeRequest(kind, target, state)
  }
}

export default defineHelper({})
