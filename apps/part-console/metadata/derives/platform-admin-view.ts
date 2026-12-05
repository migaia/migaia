/** Reactive derivation for Platform Admin integrations and presets tables (`/platform`). */
import { defineDerive, normalizeUiLocale } from '@migaia/part-host'
import { CONSOLE_DEFAULT_LOCALE } from '../helpers/preferences.ts'
import { tConsole, type IConsoleMessageKey } from '../messages/console.ts'

/** Maps raw integration governance status enums to localized console message keys. */
const STATUS_KEYS: Readonly<Record<string, IConsoleMessageKey>> = {
  approved: 'materials.statusApproved',
  deprecated: 'materials.statusDeprecated',
  blocked: 'materials.statusBlocked'
}

/**
 * Maps each platform integration category to its console label. The keys are the fixed category
 * union of the part-host integrations registry.
 */
const CATEGORY_KEYS: Readonly<Record<string, IConsoleMessageKey>> = {
  core: 'platform.category.core',
  toolchain: 'platform.category.toolchain',
  'ui-kit': 'platform.category.ui-kit',
  icons: 'platform.category.icons',
  charts: 'platform.category.charts',
  'gpu-3d': 'platform.category.gpu-3d',
  motion: 'platform.category.motion',
  router: 'platform.category.router',
  query: 'platform.category.query',
  form: 'platform.category.form',
  store: 'platform.category.store',
  schema: 'platform.category.schema'
}

/** Localizes a raw integration category, keeping an unknown category as it is. */
function localizeCategory(raw: unknown, locale: string): string {
  if (typeof raw !== 'string' || raw.trim() === '') return '—'
  /** Console label key of the category, when it is a known one. */
  const known = CATEGORY_KEYS[raw.trim()]
  return known !== undefined ? tConsole(locale, known) : raw.trim()
}

/** Localizes a raw platform integration status value (`approved` / `deprecated` / `blocked`). */
function localizePlatformStatus(raw: unknown, locale: string): string {
  if (typeof raw !== 'string' || raw.trim() === '') return '—'
  const trimmed = raw.trim()
  const key = STATUS_KEYS[trimmed.toLowerCase()]
  return key !== undefined ? tConsole(locale, key) : trimmed
}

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
    category: localizeCategory(item.category, locale),
    version:
      typeof item.version === 'string' && item.version.trim() !== '' ? item.version.trim() : '',
    status: localizePlatformStatus(item.status, locale)
  }))
  const hasIntegrationVersion = integrationRows.some((r) => r.version !== '')
  const presetRows = asRecords(c.presets).map((p, i) => ({
    id: typeof p.id === 'string' ? p.id : `preset-${i}`,
    name: typeof p.name === 'string' && p.name.trim() !== '' ? p.name.trim() : String(p.id ?? '—'),
    version: typeof p.version === 'string' && p.version.trim() !== '' ? p.version.trim() : ''
  }))
  const hasPresetVersion = presetRows.some((r) => r.version !== '')
  return {
    backHref,
    integrationRows,
    hasIntegrationRows: integrationRows.length > 0,
    hasIntegrationVersion,
    presetRows,
    hasPresetRows: presetRows.length > 0,
    hasPresetVersion
  }
}

export default defineDerive({
  reads: ['session', 'catalog'],
  compute: 'computePlatformAdminView'
})
