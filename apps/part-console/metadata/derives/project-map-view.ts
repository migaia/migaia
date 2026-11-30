/** Reactive derivation for the Project Home 3D metadata graph and Obsidian-style inspector. */
import { defineDerive } from '@migaia/part-host'
import type { IGraph3dData, IGraph3dNode } from '@migaia/part-plugin-graphics'
import type {
  ITianshuContractRow,
  ITianshuGraphKindChip,
  ITianshuGraphRelationItem,
  ITianshuSegmentOption
} from '@migaia/part-plugin-shadcn'
import { parseProjectGraph } from '../helpers/map-graph.ts'
import { tConsole } from '../messages/console.ts'

/** Projects the Obsidian-style inspector model for the selected 3D graph node. */
function buildInspector(
  graph: IGraph3dData,
  selectedId: string,
  detailRaw: unknown,
  localDepth: number,
  locale: string
) {
  const nodeById = new Map<string, IGraph3dNode>()
  for (const n of graph.nodes) nodeById.set(n.id, n)
  const node = nodeById.get(selectedId)
  const detail = detailRaw as Record<string, unknown> | null | undefined
  const dn = (detail?.node ?? detail) as Record<string, unknown> | null | undefined
  const matches =
    dn != null && (String(dn.id ?? '') === selectedId || String(dn.address ?? '') === selectedId)
  const title = (matches && typeof dn.label === 'string' ? dn.label : node?.label) ?? selectedId
  const kind = (matches && typeof dn.kind === 'string' ? dn.kind : node?.kind) ?? 'part'
  const address =
    (matches && typeof dn.address === 'string' ? dn.address : node?.address) ?? selectedId
  const loc = matches
    ? (dn.loc as { readonly file?: string; readonly line?: number } | undefined)
    : undefined
  const file =
    typeof loc?.file === 'string'
      ? loc.file
      : matches && typeof dn.file === 'string'
        ? dn.file
        : undefined
  const line =
    typeof loc?.line === 'number'
      ? loc.line
      : matches && typeof dn.line === 'number'
        ? dn.line
        : undefined
  const location = file !== undefined ? (line !== undefined ? `${file}:${line}` : file) : undefined
  const description = matches && typeof dn.description === 'string' ? dn.description : undefined

  const contractRows: ITianshuContractRow[] = []
  const rawContract = matches
    ? (detail?.contract as Record<string, unknown> | undefined)
    : undefined
  if (rawContract != null) {
    for (const [k, v] of Object.entries(rawContract)) {
      if (v === undefined || v === null) continue
      const formatted = Array.isArray(v)
        ? v.join(', ')
        : typeof v === 'object'
          ? JSON.stringify(v)
          : String(v)
      if (formatted !== '') contractRows.push({ id: k, label: k, value: formatted })
    }
  }
  const incoming: ITianshuGraphRelationItem[] = []
  const outgoing: ITianshuGraphRelationItem[] = []
  for (const edge of graph.edges) {
    if (edge.to === selectedId) {
      const src = nodeById.get(edge.from)
      incoming.push({
        id: edge.from,
        label: src?.label ?? edge.from,
        edgeKind: edge.kind,
        nodeKind: src?.kind
      })
    }
    if (edge.from === selectedId) {
      const dst = nodeById.get(edge.to)
      outgoing.push({
        id: edge.to,
        label: dst?.label ?? edge.to,
        edgeKind: edge.kind,
        nodeKind: dst?.kind
      })
    }
  }
  const usedBy = incoming.filter(
    (r) => r.edgeKind === 'uses' || r.edgeKind === 'renders' || r.edgeKind === 'reads'
  )
  const depthOptions: readonly ITianshuSegmentOption[] = [
    { id: '0', label: tConsole(locale, 'map.depthAll') },
    { id: '1', label: '1' },
    { id: '2', label: '2' },
    { id: '3', label: '3' }
  ]
  return {
    kindLabel: kind,
    title,
    address,
    location,
    description,
    contractRows,
    incoming,
    outgoing,
    usedBy,
    depth: String(localDepth),
    depthOptions
  }
}

/** Computes 3D graph topology, kind filter chips, and selected node inspector. */
export function computeProjectMapView(stores: {
  readonly session: Record<string, unknown>
  readonly ui: Record<string, unknown>
  readonly catalog: Record<string, unknown>
}) {
  const locale = stores.session.locale === 'en' ? 'en' : 'zh'
  const graph = parseProjectGraph(stores.catalog.projectMap)
  const kindCounts = new Map<string, number>()
  for (const n of graph.nodes) kindCounts.set(n.kind, (kindCounts.get(n.kind) ?? 0) + 1)
  const activeKind = String(stores.ui.mapKindFilter ?? 'all')
  const kindChips: ITianshuGraphKindChip[] = [
    {
      id: 'all',
      label: tConsole(locale, 'common.all'),
      count: graph.nodes.length,
      active: activeKind === 'all'
    }
  ]
  for (const [k, count] of kindCounts.entries())
    kindChips.push({ id: k, label: k, count, active: activeKind === k })
  const selectedNodeId = String(stores.ui.selectedNodeId ?? '')
  const hasSelection = selectedNodeId !== '' && graph.nodes.some((n) => n.id === selectedNodeId)
  const localGraphDepth = Number(stores.ui.localGraphDepth ?? 0)
  const inspector = hasSelection
    ? buildInspector(graph, selectedNodeId, stores.catalog.nodeDetail, localGraphDepth, locale)
    : buildInspector(graph, '', null, 0, locale)

  return {
    graph,
    nodeCount: graph.nodes.length,
    hasGraph: graph.nodes.length > 0,
    isEmptyGraph: graph.nodes.length === 0,
    kindChips,
    kindFilters: activeKind === 'all' ? undefined : [activeKind],
    selectedNodeId: hasSelection ? selectedNodeId : undefined,
    hasSelection,
    localGraphDepth: localGraphDepth > 0 ? localGraphDepth : undefined,
    inspector
  }
}

export default defineDerive({
  reads: ['session', 'ui', 'catalog'],
  compute: 'computeProjectMapView'
})
