/** Reactive derivation for Data (resources/models) and Materials & Integrations pages. */
import { defineDerive, resolvePartDisplayInfo } from '@migaia/part-host'
import type { ITianshuSegmentOption, ITianshuTableColumn } from '@migaia/part-plugin-shadcn'
import { MESSAGE_MATRIX_ROWS, projectMapRows, TOKEN_SWATCH_ROWS } from '../helpers/data-rows.ts'
import { govKindLabel } from '../helpers/gov-labels.ts'
import { tConsole } from '../messages/console.ts'

type IRowCol = ITianshuTableColumn<Record<string, unknown>>
const RESOURCE_KINDS = new Set(['resource', 'store', 'effect'])
const MODEL_KINDS = new Set(['type', 'derive', 'contract'])

function asRecords(raw: unknown): readonly Record<string, unknown>[] {
  return Array.isArray(raw) ? (raw as readonly Record<string, unknown>[]) : []
}

/** Computes Data tabs/tables and Materials/Integrations tables and swatches. */
export function computeDataMaterialsView(stores: {
  readonly session: Record<string, unknown>
  readonly ui: Record<string, unknown>
  readonly catalog: Record<string, unknown>
}) {
  const locale = stores.session.locale === 'en' ? 'en' : 'zh'
  const query = String(stores.ui.searchQuery ?? '')
    .trim()
    .toLowerCase()
  const scopeFilter = String(stores.ui.scopeFilter ?? 'all')
  const c = stores.catalog
  const rawMap = c.projectMap as
    | { readonly nodes?: readonly Record<string, unknown>[] }
    | null
    | undefined
  const mapNodes = Array.isArray(rawMap?.nodes) ? rawMap.nodes : []
  const resourceRows = projectMapRows(mapNodes, RESOURCE_KINDS, 'res', 'resource', query, locale)
  const modelRows = projectMapRows(mapNodes, MODEL_KINDS, 'mod', 'type', query, locale)

  const dataColumns: readonly IRowCol[] = [
    { id: 'name', header: tConsole(locale, 'common.name'), field: 'name', bold: true },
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

  const rawMc = c.materialCenter as
    | { readonly items?: readonly Record<string, unknown>[] }
    | null
    | undefined
  const mcItems = Array.isArray(rawMc?.items) ? rawMc.items : []
  const baseMaterials = mcItems.length > 0 ? mcItems : asRecords(c.materials)
  const materialRows = baseMaterials
    .filter((m) => {
      const id = String(m.address ?? m.id ?? '').toLowerCase()
      const name = String(m.label ?? m.name ?? '').toLowerCase()
      return !id.includes('tianshu-') && !name.includes('tianshu-')
    })
    .map((m, i) => {
      const rawKind = typeof m.kind === 'string' ? m.kind : 'part'
      const rawScope = typeof m.scope === 'string' ? m.scope : 'project'
      const scopeKey =
        rawScope === 'platform'
          ? 'materials.scopePlatform'
          : rawScope === 'tenant' || rawScope === 'org'
            ? 'materials.scopeTenant'
            : rawScope === 'workspace'
              ? 'materials.scopeWorkspace'
              : 'materials.scopeProject'
      const kindLabel = govKindLabel(locale, rawKind)
      const scopeLabel = tConsole(locale, scopeKey)
      const rawDesc = typeof m.description === 'string' ? m.description.trim().replace(/\b[a-z][a-z0-9_-]+:[a-z][a-z0-9_-]+\b/gi, '').trim() : ''
      const rawId = typeof m.address === 'string' ? m.address : typeof m.id === 'string' ? m.id : `mat-${i}`
      const rawName = typeof m.label === 'string' && m.label.trim() !== '' ? m.label.trim() : typeof m.name === 'string' && m.name.trim() !== '' ? m.name.trim() : rawId
      const colonIdx = rawName.indexOf(':')
      const cleanName = colonIdx > 0 && colonIdx < rawName.length - 1 ? rawName.slice(colonIdx + 1) : rawName
      const resolved = resolvePartDisplayInfo({ id: cleanName, description: rawDesc || undefined }, locale)
      return {
        id: rawId,
        name: resolved.label,
        kind: rawKind,
        kindLabel,
        description: resolved.description || rawDesc || `${scopeLabel} · ${kindLabel}`,
        scope: rawScope,
        scopeLabel,
        version: typeof m.version === 'string' && m.version.trim() !== '' ? m.version.trim() : '1.0.0'
      }
    })
    .filter(
      (r) =>
        (scopeFilter === 'all' || r.scope === scopeFilter || (scopeFilter === 'tenant' && r.scope === 'org')) &&
        (query === '' || r.name.toLowerCase().includes(query) || r.kind.toLowerCase().includes(query) || r.kindLabel.toLowerCase().includes(query))
    )
  const materialColumns: readonly IRowCol[] = [
    { id: 'name', header: tConsole(locale, 'common.name'), field: 'name', bold: true },
    { id: 'kind', header: tConsole(locale, 'materials.colKind'), field: 'kindLabel', tag: true },
    { id: 'scope', header: tConsole(locale, 'materials.colScope'), field: 'scopeLabel', tag: true },
    { id: 'description', header: tConsole(locale, 'materials.colDescription'), field: 'description' },
    { id: 'version', header: tConsole(locale, 'materials.colVersion'), field: 'version', align: 'right' }
  ]
  const scopeOptions: readonly ITianshuSegmentOption[] = [
    { id: 'all', label: tConsole(locale, 'common.all') },
    { id: 'platform', label: tConsole(locale, 'materials.scopePlatform') },
    { id: 'tenant', label: tConsole(locale, 'materials.scopeTenant') },
    { id: 'workspace', label: tConsole(locale, 'materials.scopeWorkspace') },
    { id: 'project', label: tConsole(locale, 'materials.scopeProject') }
  ]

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
  const integrationCards = intSource.slice(0, 12).map((item, i) => ({
    id: typeof item.id === 'string' ? item.id : `int-${i}`,
    name: typeof item.name === 'string' ? item.name : String(item.id ?? ''),
    category: typeof item.category === 'string' ? item.category : 'platform',
    version: typeof item.version === 'string' ? item.version : '',
    statusLabel: String(item.status ?? 'approved'),
    statusTone: item.enabled === true ? 'ok' : 'neutral',
    enabled: item.enabled === true
  }))

  return {
    dataTab,
    dataTabs,
    isResourcesTab: dataTab === 'resources',
    isModelsTab: dataTab === 'models',
    resourceRows,
    modelRows,
    dataColumns,
    hasResources: resourceRows.length > 0,
    hasModels: modelRows.length > 0,
    materialRows,
    materialColumns,
    scopeOptions,
    integrationCards,
    hasIntegrations: integrationCards.length > 0,
    hasMaterials: materialRows.length > 0,
    isEmptyMaterials: materialRows.length === 0,
    tokenSwatchRows: TOKEN_SWATCH_ROWS,
    messageMatrixRows: MESSAGE_MATRIX_ROWS
  }
}

export default defineDerive({
  reads: ['session', 'ui', 'catalog'],
  compute: 'computeDataMaterialsView'
})
