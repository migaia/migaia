/** Command target of a Material Center asset: its scope and the place that scope needs. */
import { defineHelper } from '@migaia/part-host'

/**
 * `scope`, plus the open workspace for a workspace or project asset and the open project for a
 * project asset. An org asset carries neither, whatever page it is changed from.
 */
export function govTarget(
  scope: string,
  session: Readonly<Record<string, unknown>>
): Readonly<Record<string, string>> {
  /** Target fields. */
  const target: Record<string, string> = { scope }
  /** Open workspace. */
  const workspace = String(session.activeWorkspace ?? '')
  /** Open project. */
  const project = String(session.activeProject ?? '')
  if ((scope === 'workspace' || scope === 'project') && workspace !== '') {
    target.workspace = workspace
  }
  if (scope === 'project' && project !== '') target.project = project
  return target
}

export default defineHelper({})
