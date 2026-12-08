/** Delivery actions behind the shared confirm dialog: promote and roll back an environment. */
import { defineHelper } from '@migaia/part-host'
import { projectCoords } from './action-utils.ts'
import { ConfirmKind, type IConfirmRequest, type IConfirmState } from './confirm-kind.ts'

/** Relay path of environment action `action` on environment `env` of the open project. */
function envPath(session: Readonly<Record<string, unknown>>, env: string, action: string): string {
  /** Open project coordinates. */
  const c = projectCoords(session)
  return `/api/t/${encodeURIComponent(c.tenant)}/w/${encodeURIComponent(c.workspace)}/p/${encodeURIComponent(c.project)}/env/${encodeURIComponent(env)}/${action}`
}

/** Promote `promoteFromEnv` into `promoteToEnv`, or roll `rollbackEnv` back, for the open project. */
export function deliveryRequest(
  kind: typeof ConfirmKind.promote | typeof ConfirmKind.rollback,
  state: IConfirmState
): IConfirmRequest {
  if (kind === ConfirmKind.promote) {
    return {
      path: envPath(state.session, String(state.forms.promoteToEnv || 'prod'), 'promote'),
      payload: { from: String(state.forms.promoteFromEnv || 'staging') },
      done: 'delivery.promoted'
    }
  }
  return {
    path: envPath(state.session, String(state.forms.rollbackEnv || 'prod'), 'rollback'),
    payload: {},
    done: 'delivery.rolledBack'
  }
}

export default defineHelper({})
