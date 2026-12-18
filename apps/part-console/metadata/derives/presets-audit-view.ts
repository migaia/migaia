/** Reactive derivation for Presets and Tenant Audit list pages. */
import { defineDerive, normalizeUiLocale } from '@migaia/part-host'
import { canWriteTenant } from '../helpers/gov-permission.ts'
import { CONSOLE_DEFAULT_LOCALE, type ConsoleLocale } from '../helpers/preferences.ts'
import { pluginGroupsOf, pluginLine } from '../helpers/preset-plugins.ts'
import { tConsole } from '../messages/console.ts'
import { formatAuditSentence, type IAuditSentenceEntry } from '../helpers/audit-format.ts'
import { formatRelativeTime } from '../helpers/format.ts'

/** Coerces an unknown store field to a readonly record array. */
function asRecords(raw: unknown): readonly Record<string, unknown>[] {
  return Array.isArray(raw) ? (raw as readonly Record<string, unknown>[]) : []
}

/** Level a preset belongs to: `platform`, `tenant` or `workspace`. */
function levelOf(scope: unknown): string {
  return String((scope as { readonly level?: unknown } | undefined)?.level ?? 'tenant')
}

/** Names of the levels. */
const LEVEL_KEYS = {
  platform: 'presets.originPlatform',
  tenant: 'gov.scopeShort.org',
  workspace: 'gov.scopeShort.workspace'
} as const

/** Where a preset comes from, named for the reader. */
function presetPlace(scope: unknown, locale: ConsoleLocale): { readonly origin: string } {
  const level = levelOf(scope)
  return {
    origin: Object.hasOwn(LEVEL_KEYS, level)
      ? tConsole(locale, LEVEL_KEYS[level as keyof typeof LEVEL_KEYS])
      : level
  }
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
  /** Offered plugins, which name those of each preset. */
  const groups = pluginGroupsOf(c)
  /** Level whose presets the open page owns; presets of a wider level are only shown. */
  const openLevel = String(stores.session.activeWorkspace ?? '') === '' ? 'tenant' : 'workspace'
  /** Whether the signed-in member may change presets here. */
  const canWrite = canWriteTenant(stores.session, c)
  const presetRows = asRecords(c.presets)
    .map((p, i) => ({
      id: typeof p.id === 'string' ? p.id : `preset-${i}`,
      name: typeof p.name === 'string' && p.name !== '' ? p.name : String(p.id ?? ''),
      version: typeof p.version === 'number' ? String(p.version) : '—',
      plugins: pluginLine(groups, p.defaultPlugins, locale) || '—',
      ...presetPlace(p.scope, locale),
      canEdit: canWrite && levelOf(p.scope) === openLevel
    }))
    .map((row) => ({ ...row, editLabel: `${tConsole(locale, 'gov.editBtn')} ${row.name}` }))
    .filter(
      (r) =>
        query === '' || r.name.toLowerCase().includes(query) || r.id.toLowerCase().includes(query)
    )
  const hasPresetVersion = presetRows.some((r) => r.version !== '—' && r.version !== '')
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
  return {
    presetRows,
    hasPresetVersion,
    hasPresets: presetRows.length > 0,
    isEmptyPresets: presetRows.length === 0,
    auditRows,
    hasAudit: auditRows.length > 0,
    isEmptyAudit: auditRows.length === 0
  }
}

export default defineDerive({
  reads: ['session', 'ui', 'catalog'],
  compute: 'computePresetsAuditView'
})
