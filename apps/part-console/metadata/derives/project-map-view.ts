/** Reactive derivation for the 3-column Project Map (kind filters, 3D/2D graph, Obsidian inspector). */
import { defineDerive } from '@migaia/part-host'
import type { ITianshuGraphKindChip, ITianshuSegmentOption } from '@migaia/part-plugin-shadcn'
import { formatMessage } from '@migaia/part-runtime'
import { filterUnusedParts, parseProjectGraph } from '../helpers/map-graph.ts'
import { buildMapInspector } from '../helpers/map-inspector.ts'
import { tConsole } from '../messages/console.ts'

/** Computes 3-column Project Map topology, unused-parts filter, 3D/2D mode, and node inspector. */
export function computeProjectMapView(stores: {
  readonly session: Record<string, unknown>
  readonly ui: Record<string, unknown>
  readonly catalog: Record<string, unknown>
}) {
  const locale = stores.session.locale === 'en' ? 'en' : 'zh'
  const fullGraph = parseProjectGraph(stores.catalog.projectMap)
  const showUnused = stores.ui.mapShowUnused === true
  const { graph, unusedCount } = filterUnusedParts(fullGraph, showUnused)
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
  const hasSelection = selectedNodeId !== '' && fullGraph.nodes.some((n) => n.id === selectedNodeId)
  const localGraphDepth = Number(stores.ui.localGraphDepth ?? 0)
  const inspector = hasSelection
    ? buildMapInspector(
        fullGraph,
        selectedNodeId,
        stores.catalog.nodeDetail,
        localGraphDepth,
        locale
      )
    : buildMapInspector(fullGraph, '', null, 0, locale)
  const mapStatsLabel = formatMessage(tConsole(locale, 'map.showingCounts'), {
    visible: graph.nodes.length,
    total: fullGraph.nodes.length,
    edges: graph.edges.length
  })
  const viewModeOptions: readonly ITianshuSegmentOption[] = [
    { id: '3d', label: '3D' },
    { id: '2d', label: '2D' }
  ]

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
    showUnused,
    nextShowUnused: !showUnused,
    unusedToggleLabel: `${showUnused ? '☑' : '☐'} ${tConsole(locale, 'map.unusedParts')} (${unusedCount})`,
    mapStatsLabel,
    viewModeOptions,
    depthOptions: inspector.depthOptions,
    inspector
  }
}

export default defineDerive({
  reads: ['session', 'ui', 'catalog'],
  compute: 'computeProjectMapView'
})
