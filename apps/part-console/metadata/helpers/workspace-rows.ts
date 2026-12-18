/** Rows of the workspace table on the organization overview. */
import { defineHelper } from '@migaia/part-host'

/**
 * One row per workspace with its address and project count; `projects` holds the projects of every
 * workspace.
 */
export function buildWorkspaceRows(
  workspaces: readonly { readonly id: string; readonly title: string }[],
  projects: readonly { readonly workspace: string }[],
  tenant: string
) {
  /** Project count per workspace id. */
  const counts = new Map<string, number>()
  for (const p of projects) counts.set(p.workspace, (counts.get(p.workspace) ?? 0) + 1)
  return workspaces.map((ws) => ({
    id: ws.id,
    title: ws.title,
    projectCount: String(counts.get(ws.id) ?? 0),
    href: `/t/${encodeURIComponent(tenant)}/w/${encodeURIComponent(ws.id)}`
  }))
}

export default defineHelper({})
