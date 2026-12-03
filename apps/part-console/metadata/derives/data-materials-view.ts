/** Reactive derivation for the Materials & Integrations inventory table and scope filter. */
import { defineDerive, normalizeUiLocale } from '@migaia/part-host'
import { CONSOLE_DEFAULT_LOCALE } from '../helpers/preferences.ts'
import type { ITianshuSegmentOption, ITianshuTableColumn } from '@migaia/part-plugin-shadcn'
import { resolveMaterialDisplay } from '../helpers/data-rows.ts'
import { govKindLabel } from '../helpers/gov-labels.ts'
import { tConsole, type IConsoleMessageKey } from '../messages/console.ts'

/** Table column shape for Materials list. */
type IRowCol = ITianshuTableColumn<Record<string, unknown>>

/** Coerces an unknown store value into a readonly record array. */
function asRecords(raw: unknown): readonly Record<string, unknown>[] {
  return Array.isArray(raw) ? (raw as readonly Record<string, unknown>[]) : []
}

/** Resolves the console message key for a material scope token. */
function materialScopeKey(rawScope: string): IConsoleMessageKey {
  if (rawScope === 'platform') return 'materials.scopePlatform'
  if (rawScope === 'tenant' || rawScope === 'org') return 'materials.scopeTenant'
  if (rawScope === 'workspace') return 'materials.scopeWorkspace'
  return 'materials.scopeProject'
}

/** Computes Materials table rows, columns, scope filter options, and integration cards. */
export function computeDataMaterialsView(stores: {
  readonly session: Record<string, unknown>
  readonly ui: Record<string, unknown>
  readonly catalog: Record<string, unknown>
}) {
  const locale = normalizeUiLocale(stores.session.locale, CONSOLE_DEFAULT_LOCALE)
  const query = String(stores.ui.searchQuery ?? '')
    .trim()
    .toLowerCase()
  const scopeFilter = String(stores.ui.scopeFilter ?? 'all')
  const c = stores.catalog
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
      const kindLabel = govKindLabel(locale, rawKind)
      const scopeLabel = tConsole(locale, materialScopeKey(rawScope))
      const rawId =
        typeof m.address === 'string' ? m.address : typeof m.id === 'string' ? m.id : `mat-${i}`
      const rawUnitId = typeof m.id === 'string' && m.id.trim() !== '' ? m.id.trim() : rawId
      const rawTitle =
        m.title ??
        (typeof m.name === 'string' && m.name.trim() !== '' && m.name.trim() !== rawUnitId
          ? m.name.trim()
          : undefined)
      const resolved = resolveMaterialDisplay(rawUnitId, rawTitle, m.description, locale)
      const cleanDesc = resolved.description
        .replace(/\b[a-z][a-z0-9_-]+:[a-z][a-z0-9_-]+\b/gi, '')
        .trim()
      return {
        id: rawId,
        rawUnitId,
        name: resolved.label,
        nameMono: !resolved.hasTitle,
        kind: rawKind,
        kindLabel,
        description: cleanDesc || '—',
        scope: rawScope,
        scopeLabel,
        version: typeof m.version === 'string' && m.version.trim() !== '' ? m.version.trim() : '—'
      }
    })
    .filter(
      (r) =>
        (scopeFilter === 'all' ||
          r.scope === scopeFilter ||
          (scopeFilter === 'tenant' && r.scope === 'org')) &&
        (query === '' ||
          r.name.toLowerCase().includes(query) ||
          r.rawUnitId.toLowerCase().includes(query) ||
          r.kind.toLowerCase().includes(query) ||
          r.kindLabel.toLowerCase().includes(query))
    )
  const hasMaterialDescription = materialRows.some(
    (r) => r.description !== '—' && r.description !== ''
  )
  const hasMaterialVersion = materialRows.some((r) => r.version !== '—' && r.version !== '')
  const materialColumns: readonly IRowCol[] = [
    {
      id: 'name',
      header: tConsole(locale, 'common.name'),
      field: 'name',
      bold: true,
      monoField: 'nameMono'
    },
    { id: 'kind', header: tConsole(locale, 'materials.colKind'), field: 'kindLabel', tag: true },
    { id: 'scope', header: tConsole(locale, 'materials.colScope'), field: 'scopeLabel', tag: true },
    ...(hasMaterialDescription
      ? [
          {
            id: 'description',
            header: tConsole(locale, 'materials.colDescription'),
            field: 'description'
          }
        ]
      : []),
    ...(hasMaterialVersion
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
  const scopeOptions: readonly ITianshuSegmentOption[] = [
    { id: 'all', label: tConsole(locale, 'common.all') },
    { id: 'platform', label: tConsole(locale, 'materials.scopePlatform') },
    { id: 'tenant', label: tConsole(locale, 'materials.scopeTenant') },
    { id: 'workspace', label: tConsole(locale, 'materials.scopeWorkspace') },
    { id: 'project', label: tConsole(locale, 'materials.scopeProject') }
  ]
  return {
    materialRows,
    materialColumns,
    scopeOptions,
    hasMaterials: materialRows.length > 0,
    isEmptyMaterials: materialRows.length === 0
  }
}

export default defineDerive({
  reads: ['session', 'ui', 'catalog'],
  compute: 'computeDataMaterialsView'
})
