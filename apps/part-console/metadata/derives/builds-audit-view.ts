/** Reactive derivation for Builds (short build ids + logs action), Presets, and Audit list pages. */
import { defineDerive } from '@migaia/part-host'
import type { ITianshuTableColumn } from '@migaia/part-plugin-shadcn'
import { formatAuditSentence } from '../helpers/audit-format.ts'
import { formatRelativeTime } from '../helpers/format.ts'
import { tConsole } from '../messages/console.ts'

type IRowCol = ITianshuTableColumn<Record<string, unknown>>

function asRecords(raw: unknown): readonly Record<string, unknown>[] {
  return Array.isArray(raw) ? (raw as readonly Record<string, unknown>[]) : []
}

/** Formats a build identifier into a short human-readable token (`#12` or 8-char prefix). */
function shortBuildId(rawId: unknown, index: number): string {
  if (typeof rawId !== 'string' || rawId.trim() === '') return `#${index + 1}`
  const trimmed = rawId.trim()
  if (/^#?\d+$/.test(trimmed)) return trimmed.startsWith('#') ? trimmed : `#${trimmed}`
  return trimmed.length > 10 ? `#${trimmed.slice(0, 8)}` : trimmed
}

/** Localizes build environment tokens (`dev`/`staging`/`prod`). */
function localizeEnv(raw: unknown, locale: string): string {
  const v = typeof raw === 'string' ? raw.toLowerCase() : 'staging'
  if (v === 'prod' || v === 'production') return tConsole(locale, 'builds.envProd')
  if (v === 'dev' || v === 'development') return tConsole(locale, 'builds.envDev')
  return tConsole(locale, 'builds.envStaging')
}

/** Localizes build status tokens (`succeeded`/`failed`/`running`/`queued`). */
function localizeBuildStatus(raw: unknown, locale: string): string {
  const v = typeof raw === 'string' ? raw.toLowerCase() : 'succeeded'
  if (v === 'failed' || v === 'error') return tConsole(locale, 'builds.statusFailed')
  if (v === 'running' || v === 'building') return tConsole(locale, 'builds.statusRunning')
  if (v === 'queued' || v === 'pending') return tConsole(locale, 'builds.statusQueued')
  return tConsole(locale, 'builds.statusSucceeded')
}

/** Computes Builds, Presets, and Audit table rows and columns. */
export function computeBuildsAuditView(stores: {
  readonly session: Record<string, unknown>
  readonly ui: Record<string, unknown>
  readonly catalog: Record<string, unknown>
}) {
  const locale = stores.session.locale === 'en' ? 'en' : 'zh'
  const query = String(stores.ui.searchQuery ?? '')
    .trim()
    .toLowerCase()
  const c = stores.catalog

  const buildRows = asRecords(c.builds)
    .map((b, i) => ({
      id: typeof b.id === 'string' ? b.id : `build-${i}`,
      shortId: shortBuildId(b.id, i),
      env: localizeEnv(b.env, locale),
      status: localizeBuildStatus(b.status, locale),
      logs: tConsole(locale, 'builds.logsAction'),
      createdAt: formatRelativeTime((b.createdAt ?? b.at) as string | number | undefined, locale)
        .relative
    }))
    .filter(
      (r) =>
        query === '' ||
        r.id.toLowerCase().includes(query) ||
        r.shortId.toLowerCase().includes(query) ||
        r.env.toLowerCase().includes(query)
    )

  const buildColumns: readonly IRowCol[] = [
    { id: 'shortId', header: tConsole(locale, 'builds.colId'), field: 'shortId', bold: true },
    { id: 'env', header: tConsole(locale, 'builds.colEnv'), field: 'env', tag: true },
    { id: 'status', header: tConsole(locale, 'builds.colStatus'), field: 'status', tag: true },
    { id: 'logs', header: tConsole(locale, 'builds.logsAction'), field: 'logs' },
    {
      id: 'createdAt',
      header: tConsole(locale, 'builds.colTime'),
      field: 'createdAt',
      align: 'right'
    }
  ]

  const presetRows = asRecords(c.presets)
    .map((p, i) => ({
      id: typeof p.id === 'string' ? p.id : `preset-${i}`,
      name: typeof p.name === 'string' && p.name !== '' ? p.name : String(p.id ?? ''),
      version: typeof p.version === 'string' ? p.version : '1.0.0',
      scope: typeof p.scope === 'string' ? p.scope : 'tenant'
    }))
    .filter(
      (r) =>
        query === '' || r.name.toLowerCase().includes(query) || r.id.toLowerCase().includes(query)
    )

  const presetColumns: readonly IRowCol[] = [
    { id: 'name', header: tConsole(locale, 'common.name'), field: 'name', bold: true },
    { id: 'id', header: tConsole(locale, 'common.id'), field: 'id' },
    { id: 'version', header: tConsole(locale, 'materials.colVersion'), field: 'version', tag: true }
  ]

  const nameLookup = new Map<string, string>()
  for (const w of asRecords(c.workspaces)) {
    if (typeof w.id === 'string' && typeof w.title === 'string' && w.title.trim() !== '')
      nameLookup.set(w.id, w.title.trim())
  }
  for (const p of asRecords(c.projects)) {
    if (typeof p.id === 'string' && typeof p.title === 'string' && p.title.trim() !== '')
      nameLookup.set(p.id, p.title.trim())
  }

  const auditRows = asRecords(c.audit)
    .map((rec, i) => ({
      id: typeof rec.id === 'string' ? rec.id : `audit-${i}`,
      summary: formatAuditSentence(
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
      when: formatRelativeTime(
        (rec.createdAt ?? rec.at ?? rec.timestamp) as string | number | undefined,
        locale
      ).relative
    }))
    .filter((r) => query === '' || r.summary.toLowerCase().includes(query))

  const auditColumns: readonly IRowCol[] = [
    { id: 'summary', header: tConsole(locale, 'audit.colSummary'), field: 'summary', bold: true },
    { id: 'when', header: tConsole(locale, 'builds.colTime'), field: 'when', align: 'right' }
  ]

  return {
    buildRows,
    buildColumns,
    hasBuilds: buildRows.length > 0,
    isEmptyBuilds: buildRows.length === 0,
    buildsLoading: c.buildsStatus === 'loading',
    presetRows,
    presetColumns,
    hasPresets: presetRows.length > 0,
    isEmptyPresets: presetRows.length === 0,
    auditRows,
    auditColumns,
    hasAudit: auditRows.length > 0,
    isEmptyAudit: auditRows.length === 0
  }
}

export default defineDerive({
  reads: ['session', 'ui', 'catalog'],
  compute: 'computeBuildsAuditView'
})
