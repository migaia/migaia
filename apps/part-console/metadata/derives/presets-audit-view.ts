/** Reactive derivation for Presets and Tenant Audit list pages. */
import { defineDerive, normalizeUiLocale } from '@migaia/part-host'
import { CONSOLE_DEFAULT_LOCALE } from '../helpers/preferences.ts'
import type { ITianshuTableColumn } from '@migaia/part-plugin-shadcn'
import { formatAuditSentence, type IAuditSentenceEntry } from '../helpers/audit-format.ts'
import { formatRelativeTime } from '../helpers/format.ts'
import { tConsole } from '../messages/console.ts'

/** Table column shape for Presets and Audit pages. */
type IRowCol = ITianshuTableColumn<Record<string, unknown>>

/** Coerces an unknown store field to a readonly record array. */
function asRecords(raw: unknown): readonly Record<string, unknown>[] {
  return Array.isArray(raw) ? (raw as readonly Record<string, unknown>[]) : []
}

/** Computes Presets and Audit table rows and columns. */
export function computePresetsAuditView(stores: {
  readonly session: Record<string, unknown>
  readonly ui: Record<string, unknown>
  readonly catalog: Record<string, unknown>
}) {
  const locale = normalizeUiLocale(stores.session.locale, CONSOLE_DEFAULT_LOCALE)
  const query = String(stores.ui.searchQuery ?? '')
    .trim()
    .toLowerCase()
  const c = stores.catalog
  const presetRows = asRecords(c.presets)
    .map((p, i) => ({
      id: typeof p.id === 'string' ? p.id : `preset-${i}`,
      name: typeof p.name === 'string' && p.name !== '' ? p.name : String(p.id ?? ''),
      version: typeof p.version === 'string' && p.version.trim() !== '' ? p.version.trim() : '—',
      scope: typeof p.scope === 'string' ? p.scope : 'tenant'
    }))
    .filter(
      (r) =>
        query === '' || r.name.toLowerCase().includes(query) || r.id.toLowerCase().includes(query)
    )
  const hasPresetVersion = presetRows.some((r) => r.version !== '—' && r.version !== '')
  const presetColumns: readonly IRowCol[] = [
    { id: 'name', header: tConsole(locale, 'common.name'), field: 'name', bold: true },
    { id: 'id', header: tConsole(locale, 'common.id'), field: 'id' },
    ...(hasPresetVersion
      ? [
          {
            id: 'version',
            header: tConsole(locale, 'materials.colVersion'),
            field: 'version',
            tag: true as const
          }
        ]
      : [])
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
      summary: formatAuditSentence(rec as IAuditSentenceEntry, locale, nameLookup),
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
  compute: 'computePresetsAuditView'
})
