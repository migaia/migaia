/** Pure helper building Org Overview Workspace Health table columns & rows. */
import { defineHelper } from '@migaia/part-host'
import type { ITianshuTableColumn } from '@migaia/part-plugin-shadcn'
import { tConsole } from '../messages/console.ts'

type ICol = ITianshuTableColumn<Record<string, unknown>>

/**
 * Builds the workspace table of the organization overview; `projects` holds the projects of every
 * workspace, so each row shows its own project count.
 */
export function buildWsHealth(
  workspaces: readonly { readonly id: string; readonly title: string }[],
  projects: readonly { readonly workspace: string }[],
  tenant: string,
  locale: string
) {
  const columns: readonly ICol[] = [
    { id: 'title', header: tConsole(locale, 'common.name'), field: 'title', bold: true },
    { id: 'slug', header: tConsole(locale, 'common.id'), field: 'slug' },
    {
      id: 'projectCount',
      header: tConsole(locale, 'org.wsColProjects'),
      field: 'projectCount',
      align: 'right'
    }
  ]
  /** Project count per workspace id. */
  const counts = new Map<string, number>()
  for (const p of projects) counts.set(p.workspace, (counts.get(p.workspace) ?? 0) + 1)
  const rows = workspaces.map((ws) => ({
    id: ws.id,
    title: ws.title,
    slug: ws.id,
    projectCount: String(counts.get(ws.id) ?? 0),
    href: `/t/${encodeURIComponent(tenant)}/w/${encodeURIComponent(ws.id)}`
  }))
  return { columns, rows }
}

export default defineHelper({})
