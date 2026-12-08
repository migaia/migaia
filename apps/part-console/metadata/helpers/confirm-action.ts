/** Destructive console actions behind the shared confirm dialog: what each one sends. */
import { defineHelper } from '@migaia/part-host'
import { projectCoords, workspaceCommandPath } from './action-utils.ts'
import { ConfirmKind, type IConfirmState } from './confirm-kind.ts'
import { govTarget } from './gov-target.ts'
import type { IConsoleMessageKey } from '../messages/console.ts'

/** Request one confirmed action sends, and the toast its success shows. */
export type IConfirmRequest = {
  readonly path: string
  readonly payload: Readonly<Record<string, unknown>>
  readonly done: IConsoleMessageKey
}

/** Relay path of command `name` at organization level. */
function tenantPath(session: Readonly<Record<string, unknown>>, name: string): string {
  return `/api/t/${encodeURIComponent(projectCoords(session).tenant)}/cmd/${name}`
}

/** Relay path of environment action `action` on environment `env` of the open project. */
function envPath(session: Readonly<Record<string, unknown>>, env: string, action: string): string {
  /** Open project coordinates. */
  const c = projectCoords(session)
  return `/api/t/${encodeURIComponent(c.tenant)}/w/${encodeURIComponent(c.workspace)}/p/${encodeURIComponent(c.project)}/env/${encodeURIComponent(env)}/${action}`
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
    path: tenantPath(state.session, 'governance.delete'),
    payload: { kind, id, ...govTarget(String(state.ui.confirmScope || 'org'), state.session) },
    done: 'gov.deletedToast'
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
        : {
            path: tenantPath(state.session, 'org.removeMember'),
            payload: { principal: target },
            done: 'member.removed'
          }
    case ConfirmKind.revokeGrant:
      return revokeRequest(state)
    case ConfirmKind.deleteAsset:
      return deleteAssetRequest(state, target)
    case ConfirmKind.promote:
      return {
        path: envPath(state.session, String(state.forms.promoteToEnv || 'prod'), 'promote'),
        payload: { from: String(state.forms.promoteFromEnv || 'staging') },
        done: 'delivery.promoted'
      }
    case ConfirmKind.rollback:
      return {
        path: envPath(state.session, String(state.forms.rollbackEnv || 'prod'), 'rollback'),
        payload: {},
        done: 'delivery.rolledBack'
      }
  }
}

export default defineHelper({})
