/** Workspace target of the new-project wizard: an existing workspace or one created with it. */
import { defineHelper } from '@migaia/part-host'

/** Option id of the wizard's workspace select that creates a new workspace with the project. */
export const NEW_WORKSPACE = '__new__'

/**
 * Workspace the wizard creates the project in. A choice the user made wins when it is still an
 * option; else the workspace whose page is open (`openWorkspace`, from the route; also before the
 * workspace list has loaded), else the organization's first one, else a new workspace.
 */
export function resolveWizardWorkspace(
  chosen: unknown,
  openWorkspace: unknown,
  workspaceIds: readonly string[]
): string {
  /** Ids the select offers. */
  const ids = new Set(workspaceIds)
  /** The user's choice. */
  const pick = String(chosen ?? '')
  if (pick === NEW_WORKSPACE || ids.has(pick)) return pick
  /** The workspace whose page is open. */
  const open = String(openWorkspace ?? '')
  if (open !== '' && (ids.has(open) || ids.size === 0)) return open
  return workspaceIds[0] ?? NEW_WORKSPACE
}

/** Ids of the catalog's workspace records, in their order. */
export function workspaceIdsOf(raw: unknown): readonly string[] {
  if (!Array.isArray(raw)) return []
  return (raw as readonly Record<string, unknown>[])
    .map((ws) => ws.id)
    .filter((id): id is string => typeof id === 'string' && id !== '')
}

/** Workspace id in a console path (`/t/:tenant/w/:workspace/…`), or empty. */
export function routeWorkspaceOf(path: unknown): string {
  /** Path segments. */
  const parts = String(path ?? '').split('/')
  return parts[1] === 't' && parts[3] === 'w' ? decodeURIComponent(parts[4] ?? '') : ''
}

export default defineHelper({})
