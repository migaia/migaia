/** Reactive derivation for Tenant Home and Tenant Settings (stats, workspaces, activity). */
import { defineDerive } from '@migaia/part-host'
import type { ITianshuActivityItem, ITianshuStatItem } from '@migaia/part-plugin-shadcn'
import { formatAuditSentence } from '../helpers/audit-format.ts'
import { formatRelativeTime } from '../helpers/format.ts'
import { deriveSlugFromTitle } from '../helpers/nav.ts'
import { tConsole } from '../messages/console.ts'

/** Computes Tenant Home and Tenant Settings view models. */
export function computeHomeView(stores: {
  readonly session: Record<string, unknown>
  readonly ui: Record<string, unknown>
  readonly catalog: Record<string, unknown>
  readonly forms: Record<string, unknown>
}) {
  const s = stores.session
  const u = stores.ui
  const c = stores.catalog
  const f = stores.forms
  const locale = s.locale === 'en' ? 'en' : 'zh'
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
      title: typeof w.title === 'string' && w.title.trim() !== '' ? w.title.trim() : String(w.id)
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
  const activity: readonly ITianshuActivityItem[] = rawAudit.slice(0, 6).map((rec, i) => {
    const rel = formatRelativeTime(
      (rec.createdAt ?? rec.at ?? rec.timestamp) as string | number | undefined,
      locale
    )
    return {
      id: typeof rec.id === 'string' ? rec.id : `act-${i}`,
      title: formatAuditSentence(
        {
          command: typeof rec.command === 'string' ? rec.command : undefined,
          action: typeof rec.action === 'string' ? rec.action : undefined,
          actor: typeof rec.actor === 'string' ? rec.actor : undefined,
          actorName: typeof rec.actorName === 'string' ? rec.actorName : undefined,
          target: typeof rec.target === 'string' ? rec.target : undefined,
          targetName: typeof rec.targetName === 'string' ? rec.targetName : undefined,
          project: typeof rec.project === 'string' ? rec.project : undefined,
          projectTitle: typeof rec.projectTitle === 'string' ? rec.projectTitle : undefined,
          workspace: typeof rec.workspace === 'string' ? rec.workspace : undefined,
          workspaceTitle: typeof rec.workspaceTitle === 'string' ? rec.workspaceTitle : undefined
        },
        locale,
        nameLookup
      ),
      when: rel.relative,
      tone: i === 0 ? 'accent' : undefined
    }
  })

  const stats: readonly ITianshuStatItem[] = [
    {
      id: 'workspaces',
      label: tConsole(locale, 'tenant.statWorkspaces'),
      value: workspaces.length
    },
    { id: 'projects', label: tConsole(locale, 'tenant.statProjects'), value: projects.length },
    { id: 'builds', label: tConsole(locale, 'tenant.statBuilds'), value: projects.length },
    { id: 'activity', label: tConsole(locale, 'tenant.statActivity'), value: activity.length }
  ]

  const isEmptyWorkspaces = workspaces.length === 0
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
    stats,
    workspaces,
    hasWorkspaces: !isEmptyWorkspaces,
    isEmptyWorkspaces,
    showExploreDemo:
      isEmptyWorkspaces && demoTenant !== undefined && String(demoTenant.id ?? '') !== tenant,
    activity,
    workspaceHeadVariant: u.createWsOpen || isEmptyWorkspaces ? 'default' : 'primary',
    workspaceEmptyVariant: u.createWsOpen ? 'default' : 'primary',
    previewWsSlug,
    effectiveTenantName,
    workspaceRows: workspaces.map((ws) => ({
      id: ws.id,
      title: ws.title,
      slug: ws.id,
      count: `${projects.filter((p) => p.workspace === ws.id).length} ${tConsole(locale, 'nav.projects')}`,
      href: `/t/${encodeURIComponent(tenant)}/w/${encodeURIComponent(ws.id)}`
    }))
  }
}

export default defineDerive({
  reads: ['session', 'ui', 'catalog', 'forms'],
  compute: 'computeHomeView'
})
