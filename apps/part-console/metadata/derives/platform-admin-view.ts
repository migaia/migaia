/** Reactive derivation for Platform Admin integrations and presets tables (`/platform`). */
import { defineDerive, normalizeUiLocale } from '@migaia/part-host'
import { CONSOLE_DEFAULT_LOCALE } from '../helpers/preferences.ts'
import type { ITianshuTableColumn } from '@migaia/part-plugin-shadcn'
import { tConsole, type IConsoleMessageKey } from '../messages/console.ts'

/** Maps raw integration governance status enums to localized console message keys. */
const STATUS_KEYS: Readonly<Record<string, IConsoleMessageKey>> = {
  approved: 'materials.statusApproved',
  deprecated: 'materials.statusDeprecated',
  blocked: 'materials.statusBlocked'
}

/** Localizes a raw platform integration status value (`approved` / `deprecated` / `blocked`). */
function localizePlatformStatus(raw: unknown, locale: string): string {
  if (typeof raw !== 'string' || raw.trim() === '') return '—'
  const trimmed = raw.trim()
  const key = STATUS_KEYS[trimmed.toLowerCase()]
  return key !== undefined ? tConsole(locale, key) : trimmed
}

/** Table column shape for Platform Admin integrations and presets sections. */
type IRowCol = ITianshuTableColumn<Record<string, unknown>>

/** Coerces an unknown store field to a readonly record array. */
function asRecords(raw: unknown): readonly Record<string, unknown>[] {
  return Array.isArray(raw) ? (raw as readonly Record<string, unknown>[]) : []
}

/** Computes Platform Admin navigation back link, integrations table, and presets table. */
export function computePlatformAdminView(stores: {
  readonly session: Record<string, unknown>
  readonly catalog: Record<string, unknown>
}) {
  const locale = normalizeUiLocale(stores.session.locale, CONSOLE_DEFAULT_LOCALE)
  const c = stores.catalog
  const activeTenant = String(stores.session.activeTenant ?? '')
  const backHref = activeTenant !== '' ? `/t/${encodeURIComponent(activeTenant)}` : '/select-tenant'
  const platIntRaw = (
    c.platformIntegrations as
      | { readonly items?: readonly Record<string, unknown>[] }
      | null
      | undefined
  )?.items
  const integrationRows = asRecords(platIntRaw).map((item, i) => ({
    id: typeof item.id === 'string' ? item.id : `int-${i}`,
    name:
      typeof item.name === 'string' && item.name.trim() !== ''
        ? item.name.trim()
        : String(item.id ?? '—'),
    category:
      typeof item.category === 'string' && item.category.trim() !== '' ? item.category.trim() : '—',
    version:
      typeof item.version === 'string' && item.version.trim() !== '' ? item.version.trim() : '',
    status: localizePlatformStatus(item.status, locale)
  }))
  const hasIntegrationVersion = integrationRows.some((r) => r.version !== '')
  const integrationColumns: readonly IRowCol[] = [
    { id: 'name', header: tConsole(locale, 'common.name'), field: 'name', bold: true },
    {
      id: 'category',
      header: tConsole(locale, 'platform.colCategory'),
      field: 'category',
      tag: true
    },
    { id: 'status', header: tConsole(locale, 'platform.colStatus'), field: 'status', tag: true },
    ...(hasIntegrationVersion
      ? [
          {
            id: 'version',
            header: tConsole(locale, 'materials.colVersion'),
            field: 'version',
            align: 'right' as const
          }
        ]
      : [])
  ]
  const presetRows = asRecords(c.presets).map((p, i) => ({
    id: typeof p.id === 'string' ? p.id : `preset-${i}`,
    name: typeof p.name === 'string' && p.name.trim() !== '' ? p.name.trim() : String(p.id ?? '—'),
    version: typeof p.version === 'string' && p.version.trim() !== '' ? p.version.trim() : ''
  }))
  const hasPresetVersion = presetRows.some((r) => r.version !== '')
  const presetColumns: readonly IRowCol[] = [
    { id: 'name', header: tConsole(locale, 'common.name'), field: 'name', bold: true },
    { id: 'id', header: tConsole(locale, 'common.id'), field: 'id' },
    ...(hasPresetVersion
      ? [
          {
            id: 'version',
            header: tConsole(locale, 'materials.colVersion'),
            field: 'version',
            align: 'right' as const
          }
        ]
      : [])
  ]
  return { backHref, integrationRows, integrationColumns, presetRows, presetColumns }
}

export default defineDerive({
  reads: ['session', 'catalog'],
  compute: 'computePlatformAdminView'
})
