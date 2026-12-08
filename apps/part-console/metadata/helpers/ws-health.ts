/** Pure helper building Org Overview Workspace Health table columns & rows. */
import { defineHelper } from '@migaia/part-host'
import type { ITianshuTableColumn } from '@migaia/part-plugin-shadcn'
import { tConsole } from '../messages/console.ts'

type ICol = ITianshuTableColumn<Record<string, unknown>>

/** Cell text of a count the console has not loaded. */
const UNKNOWN_COUNT = '—'

/**
 * Builds the workspace table of the organization overview. Projects are loaded for one workspace at
 * a time (`loadedWorkspace`), so only its row shows a project count; the others show a dash rather
 * than a wrong zero.
 */
export function buildWsHealth(
  workspaces: readonly { readonly id: string; readonly title: string }[],
  projects: readonly { readonly workspace: string }[],
  loadedWorkspace: string,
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
  /** Project count of the loaded workspace. */
  let loaded = 0
  for (const p of projects) if (p.workspace === loadedWorkspace) loaded += 1
  const rows = workspaces.map((ws) => ({
    id: ws.id,
    title: ws.title,
    slug: ws.id,
    projectCount: ws.id === loadedWorkspace ? String(loaded) : UNKNOWN_COUNT,
    href: `/t/${encodeURIComponent(tenant)}/w/${encodeURIComponent(ws.id)}`
  }))
  return { columns, rows }
}

export default defineHelper({})
