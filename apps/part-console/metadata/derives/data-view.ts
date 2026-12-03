/** Reactive derivation for the Project Data page (resources/stores/effects vs models/derives). */
import { defineDerive, normalizeUiLocale } from '@migaia/part-host'
import { CONSOLE_DEFAULT_LOCALE } from '../helpers/preferences.ts'
import type { ITianshuTableColumn } from '@migaia/part-plugin-shadcn'
import { projectMapRows } from '../helpers/data-rows.ts'
import { tConsole } from '../messages/console.ts'

/** Table column shape for Project Data tables. */
type IRowCol = ITianshuTableColumn<Record<string, unknown>>

/** Graph node kinds grouped under the Resources & State tab. */
const RESOURCE_KINDS: ReadonlySet<string> = new Set(['resource', 'store', 'effect'])

/** Graph node kinds grouped under the Models & Contracts tab. */
const MODEL_KINDS: ReadonlySet<string> = new Set(['model', 'context', 'derive', 'type', 'contract'])

/** Computes Data page tab selection, resource rows, model rows, and localized columns. */
export function computeDataView(stores: {
  readonly session: Record<string, unknown>
  readonly ui: Record<string, unknown>
  readonly catalog: Record<string, unknown>
}) {
  const locale = normalizeUiLocale(stores.session.locale, CONSOLE_DEFAULT_LOCALE)
  const query = String(stores.ui.searchQuery ?? '')
    .trim()
    .toLowerCase()
  const rawMap = stores.catalog.projectMap as
    | { readonly nodes?: readonly Record<string, unknown>[] }
    | null
    | undefined
  const mapNodes = Array.isArray(rawMap?.nodes) ? rawMap.nodes : []
  const resourceRows = projectMapRows(mapNodes, RESOURCE_KINDS, 'res', 'resource', query, locale)
  const modelRows = projectMapRows(mapNodes, MODEL_KINDS, 'mod', 'type', query, locale)
  const dataColumns: readonly IRowCol[] = [
    {
      id: 'name',
      header: tConsole(locale, 'common.name'),
      field: 'name',
      bold: true,
      monoField: 'nameMono'
    },
    { id: 'kind', header: tConsole(locale, 'common.kind'), field: 'kind', tag: true }
  ]
  const dataTab = String(stores.ui.dataTab ?? 'resources') === 'models' ? 'models' : 'resources'
  const dataTabs = [
    {
      id: 'resources',
      label: tConsole(locale, 'data.tabResources'),
      active: dataTab === 'resources'
    },
    { id: 'models', label: tConsole(locale, 'data.tabModels'), active: dataTab === 'models' }
  ]
  return {
    dataTab,
    dataTabs,
    isResourcesTab: dataTab === 'resources',
    isModelsTab: dataTab === 'models',
    resourceRows,
    modelRows,
    dataColumns,
    hasResources: resourceRows.length > 0,
    hasModels: modelRows.length > 0
  }
}

export default defineDerive({
  reads: ['session', 'ui', 'catalog'],
  compute: 'computeDataView'
})
