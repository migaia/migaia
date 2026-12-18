/** Rows about workspaces: the overview tables and the delete dialog. */
import { defineHelper } from '@migaia/part-host'
import { tConsole } from '../messages/console.ts'

/**
 * One row per workspace with its address, project count and whether the reader may delete it;
 * `projects` holds the projects of every workspace.
 */
export function buildWorkspaceRows(
  workspaces: readonly {
    readonly id: string
    readonly title: string
    readonly canAdmin?: boolean
  }[],
  projects: readonly { readonly workspace: string }[],
  tenant: string,
  canWrite: boolean
) {
  /** Project count per workspace id. */
  const counts = new Map<string, number>()
  for (const p of projects) counts.set(p.workspace, (counts.get(p.workspace) ?? 0) + 1)
  return workspaces.map((ws) => ({
    id: ws.id,
    title: ws.title,
    projectCount: String(counts.get(ws.id) ?? 0),
    canDelete: canWrite && ws.canAdmin === true,
    href: `/t/${encodeURIComponent(tenant)}/w/${encodeURIComponent(ws.id)}`
  }))
}

/** Seconds in a day; purge delays are shown in whole days. */
const DAY_SECONDS = 86400

/** One row per deleted workspace with the whole days left to restore it. */
export function buildDeletedWorkspaceRows(deleted: unknown, locale: string) {
  return (
    Array.isArray(deleted) ? (deleted as readonly Readonly<Record<string, unknown>>[]) : []
  ).map((ws) => ({
    id: String(ws.id),
    title: typeof ws.title === 'string' && ws.title.trim() !== '' ? ws.title : String(ws.id),
    status: tConsole(locale, 'workspace.purgeIn').replace(
      '{days}',
      String(Math.ceil(Number(ws.purgeInSeconds ?? 0) / DAY_SECONDS))
    )
  }))
}

/** Counts of `org.workspaceContents` in display order, each with the key of its label. */
const HOLDINGS = [
  ['deletedProjects', 'workspace.holdsDeletedProjects'],
  ['materials', 'workspace.holdsMaterials'],
  ['presets', 'workspace.holdsPresets'],
  ['members', 'workspace.holdsMembers'],
  ['tokens', 'workspace.holdsTokens']
] as const

/** Rows of what a workspace holds, without the kinds it has none of. */
export function workspaceHoldings(contents: unknown, locale: string) {
  /** Counts by name. */
  const counts = (contents ?? {}) as Readonly<Record<string, unknown>>
  return HOLDINGS.filter(([id]) => Number(counts[id] ?? 0) > 0).map(([id, key]) => ({
    id,
    label: tConsole(locale, key),
    count: String(counts[id])
  }))
}

/** How long a deleted workspace can be restored; empty when the service does not say. */
export function workspaceKeepText(contents: unknown, locale: string): string {
  /** Days from the service's rules. */
  const days = (contents as { readonly keepDays?: number } | undefined)?.keepDays
  return days === undefined
    ? ''
    : tConsole(locale, 'workspace.deleteKeep').replace('{days}', String(days))
}

export default defineHelper({})
