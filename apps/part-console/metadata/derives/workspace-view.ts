/** Reactive derivation for Workspace Home (3-column project cards and recent activity). */
import { defineDerive, normalizeUiLocale } from '@migaia/part-host'
import { CONSOLE_DEFAULT_LOCALE } from '../helpers/preferences.ts'
import type { ITianshuActivityItem } from '@migaia/part-plugin-shadcn'
import { formatAuditSentence, type IAuditSentenceEntry } from '../helpers/audit-format.ts'
import { formatRelativeTime } from '../helpers/format.ts'
import { tConsole } from '../messages/console.ts'

/** Resolves a localized environment tag label for a project preset/env token. */
function localizeProjectEnvTag(preset: string, locale: string): string {
  if (preset === 'prod') return tConsole(locale, 'builds.envProd')
  if (preset === 'staging') return tConsole(locale, 'builds.envStaging')
  if (preset === 'dev') return tConsole(locale, 'builds.envDev')
  return preset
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
      preset: typeof p.preset === 'string' ? p.preset : 'dev'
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
  return {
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
      statusLabel: `${tConsole(locale, 'org.wsHealthy')} · ${localizeProjectEnvTag(proj.preset, locale)}`,
      statusTone: 'success',
      href: `/t/${encodeURIComponent(tenant)}/w/${encodeURIComponent(workspace)}/p/${encodeURIComponent(proj.id)}`
    }))
  }
}

export default defineDerive({
  reads: ['session', 'ui', 'catalog'],
  compute: 'computeWorkspaceView'
})
