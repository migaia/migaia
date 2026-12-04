/** Reactive derivation for Materials page connected integrations list. */
import { defineDerive, normalizeUiLocale } from '@migaia/part-host'
import { CONSOLE_DEFAULT_LOCALE } from '../helpers/preferences.ts'
import { tConsole, type IConsoleMessageKey } from '../messages/console.ts'

/** Maps raw integration governance status enums to localized console message keys. */
const INTEGRATION_STATUS_KEYS: Readonly<Record<string, IConsoleMessageKey>> = {
  approved: 'materials.statusApproved',
  deprecated: 'materials.statusDeprecated',
  blocked: 'materials.statusBlocked'
}

/** Localizes a raw integration status value (`approved` / `deprecated` / `blocked`). */
function localizeIntegrationStatus(raw: unknown, locale: string): string {
  const key = INTEGRATION_STATUS_KEYS[String(raw ?? 'approved').toLowerCase()]
  return key !== undefined ? tConsole(locale, key) : String(raw ?? '')
}

/** Separator between the category and the version in a card's meta line. */
const META_SEPARATOR = ' · '

/** Joins the non-empty category and version into one card meta line. */
function integrationMeta(category: string, version: string): string {
  return [category, version].filter((part) => part !== '').join(META_SEPARATOR)
}

/** Computes connected integration cards for the Materials & Integrations page. */
export function computeMaterialsIntegrationsView(stores: {
  readonly session: Record<string, unknown>
  readonly catalog: Record<string, unknown>
}) {
  const locale = normalizeUiLocale(stores.session.locale, CONSOLE_DEFAULT_LOCALE)
  const c = stores.catalog
  const projInt = (
    c.projectIntegrations as
      | { readonly items?: readonly Record<string, unknown>[] }
      | null
      | undefined
  )?.items
  const platInt = (
    c.platformIntegrations as
      | { readonly items?: readonly Record<string, unknown>[] }
      | null
      | undefined
  )?.items
  const intSource = Array.isArray(projInt) ? projInt : Array.isArray(platInt) ? platInt : []
  const integrationCards = intSource.slice(0, 12).map((item, i) => {
    /** Integration category, `platform` when the catalog gives none. */
    const category = typeof item.category === 'string' ? item.category : 'platform'
    /** Integration version, empty when the catalog gives none. */
    const version = typeof item.version === 'string' ? item.version : ''
    return {
      id: typeof item.id === 'string' ? item.id : `int-${i}`,
      name: typeof item.name === 'string' ? item.name : String(item.id ?? ''),
      meta: integrationMeta(category, version),
      statusLabel: localizeIntegrationStatus(item.status, locale),
      statusTone: item.enabled === true ? 'ok' : 'neutral',
      enabled: item.enabled === true
    }
  })
  return {
    integrationCards,
    hasIntegrations: integrationCards.length > 0
  }
}

export default defineDerive({
  reads: ['session', 'catalog'],
  compute: 'computeMaterialsIntegrationsView'
})
