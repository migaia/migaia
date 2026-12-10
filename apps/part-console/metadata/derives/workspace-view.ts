/** Reactive derivation for Workspace Home (3-column project cards and recent activity). */
import { defineDerive, normalizeUiLocale } from '@migaia/part-host'
import { CONSOLE_DEFAULT_LOCALE } from '../helpers/preferences.ts'
import type { ITianshuActivityItem } from '@migaia/part-plugin-shadcn'
import { formatAuditSentence, type IAuditSentenceEntry } from '../helpers/audit-format.ts'
import { isActivityEntry } from '../helpers/audit-verbs.ts'
import { formatRelativeTime } from '../helpers/format.ts'
import { ProjectShelf } from '../helpers/project-shelf.ts'
import { tConsole } from '../messages/console.ts'

/** Card label of the preset a project was made from (`<id> · v<version>`), or that it has none. */
function presetLabel(preset: unknown, locale: string): string {
  /** Preset reference of the project summary. */
  const ref = preset as { readonly id?: unknown; readonly version?: unknown } | undefined
  if (typeof ref?.id !== 'string' || ref.id === '') return tConsole(locale, 'project.presetNone')
  return `${ref.id} · v${String(ref.version ?? 1)}`
}

/** Seconds in a day; purge delays are shown in whole days. */
const DAY_SECONDS = 86400

/** True when the project summary grants `right` (`archive` or `delete`) to the caller. */
function rightOf(p: Readonly<Record<string, unknown>>, right: 'archive' | 'delete'): boolean {
  return (p.can as Readonly<Record<string, unknown>> | undefined)?.[right] === true
}

/** Shelved project row: status text and the label of the action that brings it back. */
function shelvedRow(p: Readonly<Record<string, unknown>>, locale: string, canWrite: boolean) {
  /** True for a deleted project waiting for purge. */
  const deleted = p.shelf === ProjectShelf.deleted
  /** Whole days left before the purge. */
  const days = Math.ceil(Number(p.purgeInSeconds ?? 0) / DAY_SECONDS)
  return {
    id: String(p.id),
    title: typeof p.title === 'string' && p.title.trim() !== '' ? p.title.trim() : String(p.id),
    shelf: deleted ? ProjectShelf.deleted : ProjectShelf.archived,
    status: deleted
      ? tConsole(locale, 'project.shelfDeleted').replace('{days}', String(days))
      : tConsole(locale, 'project.shelfArchived'),
    actionLabel: tConsole(locale, deleted ? 'project.restore' : 'project.unarchive'),
    // Restoring needs the delete right, unarchiving the archive right.
    canRestore: canWrite && rightOf(p, deleted ? 'delete' : 'archive')
  }
}

/** Computes Workspace Home 3-column project cards, header button variants, and recent activity. */
export function computeWorkspaceView(stores: {
  readonly session: Record<string, unknown>
  readonly ui: Record<string, unknown>
  readonly catalog: Record<string, unknown>
}) {
  const s = stores.session
  const u = stores.ui
  const c = stores.catalog
  const locale = normalizeUiLocale(s.locale, CONSOLE_DEFAULT_LOCALE)
  const tenant = String(s.activeTenant ?? '')
  const workspace = String(s.activeWorkspace ?? '')
  const rootMe = c.me as
    | ({ readonly output?: Record<string, unknown> } & Record<string, unknown>)
    | undefined
  const tenants = (rootMe?.output?.tenants ?? rootMe?.tenants ?? []) as readonly Record<
    string,
    unknown
  >[]
  const matched = tenants.find((t) => t.id === tenant)
  const canWrite = !(matched?.name === 'Demo' || tenant === 'demo' || matched?.role === 'viewer')
  const rawWs = Array.isArray(c.workspaces)
    ? (c.workspaces as readonly Record<string, unknown>[])
    : []
  const rawProj = Array.isArray(c.projects)
    ? (c.projects as readonly Record<string, unknown>[])
    : []
  const wsTitle =
    rawWs.find((w) => w.id === workspace && typeof w.title === 'string' && w.title.trim() !== '')
      ?.title ?? workspace
  const wsProjects = rawProj
    .filter((p) => typeof p.id === 'string' && p.id !== '')
    .map((p) => ({
      id: String(p.id),
      title: typeof p.title === 'string' && p.title.trim() !== '' ? p.title.trim() : String(p.id),
      workspace: typeof p.workspace === 'string' ? p.workspace : workspace,
      preset: presetLabel(p.preset, locale),
      canManage: rightOf(p, 'archive') || rightOf(p, 'delete')
    }))
    .filter((p) => p.workspace === workspace || workspace === '')
  const isEmptyProjects = wsProjects.length === 0
  const nameLookup = new Map<string, string>()
  for (const w of rawWs) {
    if (typeof w.id === 'string' && typeof w.title === 'string' && w.title.trim() !== '')
      nameLookup.set(w.id, w.title.trim())
  }
  for (const p of wsProjects) nameLookup.set(p.id, p.title)
  const recentActivity: readonly ITianshuActivityItem[] = (
    Array.isArray(c.audit) ? (c.audit as readonly Record<string, unknown>[]) : []
  )
    // The list is the organization's (workspace-scoped listing needs workspace admin): keep this
    // workspace's entries only.
    .filter((rec) => (workspace === '' || rec.workspace === workspace) && isActivityEntry(rec))
    .slice(0, 5)
    .map((rec, i) => ({
      id: typeof rec.id === 'string' ? rec.id : `ws-act-${i}`,
      title: formatAuditSentence(rec as IAuditSentenceEntry, locale, nameLookup),
      when: formatRelativeTime(
        (rec.createdAt ?? rec.at ?? rec.timestamp) as string | number | undefined,
        locale
      ).relative,
      tone: i === 0 ? 'accent' : undefined
    }))
  /** Archived projects and projects waiting for purge. */
  const shelvedRows = (
    Array.isArray(c.shelvedProjects)
      ? (c.shelvedProjects as readonly Record<string, unknown>[])
      : []
  )
    .filter((p) => typeof p.id === 'string' && p.id !== '')
    .map((p) => shelvedRow(p, locale, canWrite))
  /** Id of the project the manage dialog acts on. */
  const manageId = String(u.projectManageId ?? '')
  return {
    shelvedRows,
    hasShelved: shelvedRows.length > 0,
    manageTitle: `${tConsole(locale, 'project.manageTitle')} · ${String(u.projectManageTitle || manageId)}`,
    manageDeleteHelp: tConsole(locale, 'project.deleteConfirmHelp').replace('{id}', manageId),
    canWrite,
    workspaceTitle: String(wsTitle),
    projects: wsProjects,
    hasProjects: !isEmptyProjects,
    isEmptyProjects,
    recentActivity,
    hasRecentActivity: recentActivity.length > 0,
    projectHeadVariant: u.createProjOpen || isEmptyProjects ? 'default' : 'primary',
    projectEmptyVariant: u.createProjOpen ? 'default' : 'primary',
    projectRows: wsProjects.map((proj) => ({
      id: proj.id,
      title: proj.title,
      slug: `${workspace}/${proj.id}`,
      preset: proj.preset,
      statusLabel: proj.preset,
      statusTone: 'neutral',
      canManage: canWrite && proj.canManage,
      href: `/t/${encodeURIComponent(tenant)}/w/${encodeURIComponent(workspace)}/p/${encodeURIComponent(proj.id)}`
    }))
  }
}

export default defineDerive({
  reads: ['session', 'ui', 'catalog'],
  compute: 'computeWorkspaceView'
})
