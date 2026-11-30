/** Pure helper building Org Overview Workspace Health table columns & rows. */
import { defineHelper } from '@migaia/part-host'
import type { ITianshuTableColumn } from '@migaia/part-plugin-shadcn'
import { tConsole } from '../messages/console.ts'

type ICol = ITianshuTableColumn<Record<string, unknown>>

/** Builds Workspace Health table columns & rows for Org Overview. */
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
    },
    {
      id: 'statusLabel',
      header: tConsole(locale, 'org.wsColStatus'),
      field: 'statusLabel',
      tag: true,
      align: 'right'
    }
  ]
  const rows = workspaces.map((ws) => ({
    id: ws.id,
    title: ws.title,
    slug: ws.id,
    projectCount: String(projects.filter((p) => p.workspace === ws.id).length),
    statusLabel: tConsole(locale, 'org.wsHealthy'),
    href: `/t/${encodeURIComponent(tenant)}/w/${encodeURIComponent(ws.id)}`
  }))
  return { columns, rows }
}

export default defineHelper({})
