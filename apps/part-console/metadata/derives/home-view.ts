/** Reactive derivation for Org Overview (`组织 · 汇总`) and Tenant Settings. */
import { defineDerive, normalizeUiLocale } from '@migaia/part-host'
import { CONSOLE_DEFAULT_LOCALE } from '../helpers/preferences.ts'
import type { ITianshuStatItem } from '@migaia/part-plugin-shadcn'
import { auditActivityItem } from '../helpers/audit-format.ts'
import { isActivityEntry } from '../helpers/audit-verbs.ts'
import { deriveSlugFromTitle } from '../helpers/nav.ts'
import { buildOrgMatrix, weekActivityStat, weekBuildsStat } from '../helpers/org-summary.ts'
import { parseMe } from '../helpers/shell-parse.ts'
import { buildDeletedWorkspaceRows, buildWorkspaceRows } from '../helpers/workspace-rows.ts'
import { tConsole } from '../messages/console.ts'

/** Computes Org Overview KPIs, Material Inheritance Matrix, Workspace health, and activity. */
export function computeHomeView(stores: {
  readonly session: Record<string, unknown>
  readonly catalog: Record<string, unknown>
  readonly forms: Record<string, unknown>
}) {
  const s = stores.session
  const c = stores.catalog
  const f = stores.forms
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
  const demoTenant = tenants.find((t) => t.name === 'Demo' || t.id === 'demo')
  const isReadOnlyDemo = matched?.name === 'Demo' || tenant === 'demo' || matched?.role === 'viewer'
  const canWrite = !isReadOnlyDemo
  /** Only an owner may delete, and never a personal space (also not one promoted to a team). */
  const canDeleteTenant =
    canWrite &&
    matched?.role === 'owner' &&
    matched.personal !== true &&
    tenant !== (String(s.userId ?? '') || parseMe(rootMe).userId)

  const rawWs = Array.isArray(c.workspaces)
    ? (c.workspaces as readonly Record<string, unknown>[])
    : []
  const rawProj = Array.isArray(c.projects)
    ? (c.projects as readonly Record<string, unknown>[])
    : []
  const workspaces = rawWs
    .filter((w) => typeof w.id === 'string' && w.id !== '')
    .map((w) => ({
      id: String(w.id),
      title: typeof w.title === 'string' && w.title.trim() !== '' ? w.title.trim() : String(w.id),
      canAdmin: (w.can as { readonly admin?: unknown } | undefined)?.admin === true
    }))
  const projects = rawProj
    .filter((p) => typeof p.id === 'string' && p.id !== '')
    .map((p) => ({
      id: String(p.id),
      title: typeof p.title === 'string' && p.title.trim() !== '' ? p.title.trim() : String(p.id),
      workspace: typeof p.workspace === 'string' ? p.workspace : (workspaces[0]?.id ?? workspace)
    }))

  const nameLookup = new Map<string, string>()
  for (const w of workspaces) nameLookup.set(w.id, w.title)
  for (const p of projects) nameLookup.set(p.id, p.title)

  const rawAudit = Array.isArray(c.audit) ? (c.audit as readonly Record<string, unknown>[]) : []
  const activity = rawAudit
    .filter(isActivityEntry)
    .slice(0, 6)
    .map((rec, i) => {
      const item = auditActivityItem(rec, i, 'act', locale, nameLookup)
      /** One line naming the event and its time, for a node of the folded rail. */
      return { ...item, summary: `${String(item.title)} · ${item.when}` }
    })

  const stats: readonly ITianshuStatItem[] = [
    {
      id: 'workspaces',
      label: tConsole(locale, 'tenant.statWorkspaces'),
      value: String(workspaces.length)
    },
    {
      id: 'projects',
      label: tConsole(locale, 'tenant.statProjects'),
      value: String(projects.length)
    },
    {
      id: 'builds',
      label: tConsole(locale, 'tenant.statBuilds'),
      value: weekBuildsStat(c.weekBuilds)
    },
    {
      id: 'activity',
      label: tConsole(locale, 'tenant.statActivity'),
      value: weekActivityStat(c.weekActivity)
    }
  ]

  const matrix = buildOrgMatrix(c.orgSummary, locale, { tenant, workspaces, projects })
  const isEmptyWorkspaces = workspaces.length === 0
  /** Deleted workspaces this account may bring back. */
  const deletedWorkspaceRows = canWrite
    ? buildDeletedWorkspaceRows(c.deletedWorkspaces, locale)
    : []
  const previewWsSlug =
    String(f.newWorkspaceId ?? '').trim() ||
    (String(f.newWorkspaceTitle ?? '').trim() !== ''
      ? deriveSlugFromTitle(String(f.newWorkspaceTitle ?? ''), 'ws')
      : 'workspace')
  const effectiveTenantName =
    String(f.renameTenantName ?? '').trim() !== ''
      ? String(f.renameTenantName ?? '')
      : String(matched?.name ?? tenant)

  return {
    isReadOnlyDemo,
    canWrite,
    canDeleteTenant,
    stats,
    workspaces,
    hasWorkspaces: !isEmptyWorkspaces,
    isEmptyWorkspaces,
    showExploreDemo:
      isEmptyWorkspaces && demoTenant !== undefined && String(demoTenant.id ?? '') !== tenant,
    activity,
    hasActivity: activity.length > 0,
    matrixRows: matrix.rows,
    previewWsSlug,
    effectiveTenantName,
    workspaceRows: buildWorkspaceRows(workspaces, projects, tenant, canWrite),
    deletedWorkspaceRows,
    hasDeletedWorkspaces: deletedWorkspaceRows.length > 0
  }
}

export default defineDerive({
  reads: ['session', 'catalog', 'forms'],
  compute: 'computeHomeView'
})
