/** Reactive derivation for the 3-column Project Map (kind filters, 3D/2D graph, Obsidian inspector). */
import { defineDerive, normalizeUiLocale } from '@migaia/part-host'
import { CONSOLE_DEFAULT_LOCALE } from '../helpers/preferences.ts'
import type { ITianshuSegmentOption } from '@migaia/part-plugin-shadcn'
import { formatMessage } from '@migaia/part-runtime'
import { govKindLabel } from '../helpers/gov-labels.ts'
import { filterUnusedParts } from '../helpers/map-filter.ts'
import { parseProjectGraphWithMeta } from '../helpers/map-graph.ts'
import { buildMapInspector } from '../helpers/map-inspector.ts'
import { tConsole } from '../messages/console.ts'

/** Internal graph node kinds hidden from user-facing kind filter UI. */
const INTERNAL_MAP_KINDS = new Set(['slot', 'node', 'resource-op', 'error-code'])

/** Per-kind semantic color indicator swatch for the vertical kind legend. */
const KIND_SWATCH: Readonly<Record<string, string>> = {
  page: '◆',
  part: '●',
  store: '■',
  derive: '▲',
  effect: '◈',
  resource: '◉',
  model: '▣',
  layout: '▤',
  fragment: '▥',
  theme: '◐',
  messages: '◒'
}

/** Computes 3-column Project Map topology, unused-parts filter, 3D/2D mode, and node inspector. */
export function computeProjectMapView(stores: {
  readonly session: Record<string, unknown>
  readonly ui: Record<string, unknown>
  readonly catalog: Record<string, unknown>
}) {
  const locale = normalizeUiLocale(stores.session.locale, CONSOLE_DEFAULT_LOCALE)
  const { graph: fullGraph, metaById } = parseProjectGraphWithMeta(
    stores.catalog.projectMap,
    locale
  )
  const showUnused = stores.ui.mapShowUnused === true
  const { graph, unusedCount } = filterUnusedParts(fullGraph, showUnused)
  const kindCounts = new Map<string, number>()
  for (const n of graph.nodes) {
    if (INTERNAL_MAP_KINDS.has(n.kind)) continue
    kindCounts.set(n.kind, (kindCounts.get(n.kind) ?? 0) + 1)
  }
  const activeKind = String(stores.ui.mapKindFilter ?? 'all')
  const kindFilterRows: {
    readonly id: string
    readonly label: string
    readonly variant: string
    readonly active: boolean
  }[] = [
    {
      id: 'all',
      label: `${activeKind === 'all' ? '☑' : '☐'} ${tConsole(locale, 'common.all')} (${graph.nodes.length})`,
      variant: activeKind === 'all' ? 'default' : 'ghost',
      active: activeKind === 'all'
    }
  ]
  for (const [k, count] of kindCounts.entries()) {
    const isActive = activeKind === k
    const swatch = KIND_SWATCH[k] ?? '●'
    kindFilterRows.push({
      id: k,
      label: `${isActive ? '☑' : '☐'} ${swatch} ${govKindLabel(locale, k)} (${count})`,
      variant: isActive ? 'default' : 'ghost',
      active: isActive
    })
  }
  const rawProj = Array.isArray(stores.catalog.projects)
    ? (stores.catalog.projects as readonly Record<string, unknown>[])
    : []
  const activeProjectId = String(stores.session.activeProject ?? '')
  const projRec = rawProj.find((p) => p.id === activeProjectId)
  const projectTitle =
    typeof projRec?.title === 'string' && projRec.title.trim() !== ''
      ? projRec.title.trim()
      : activeProjectId
  const selectedNodeId = String(stores.ui.selectedNodeId ?? '')
  const matchedNode =
    selectedNodeId !== ''
      ? fullGraph.nodes.find((n) => n.id === selectedNodeId || n.address === selectedNodeId)
      : undefined
  const resolvedSelectedId = matchedNode?.id ?? ''
  const hasSelection = resolvedSelectedId !== ''
  const localGraphDepth = Number(stores.ui.localGraphDepth ?? 0)
  const inspector = hasSelection
    ? buildMapInspector(
        fullGraph,
        resolvedSelectedId,
        stores.catalog.nodeDetail,
        localGraphDepth,
        locale,
        projectTitle,
        metaById
      )
    : buildMapInspector(fullGraph, '', null, 0, locale, projectTitle, metaById)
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
    kindFilterRows,
    kindFilters: activeKind === 'all' ? undefined : [activeKind],
    selectedNodeId: hasSelection ? resolvedSelectedId : undefined,
    hasSelection,
    localGraphDepth: localGraphDepth > 0 ? localGraphDepth : undefined,
    showUnused,
    nextShowUnused: !showUnused,
    unusedToggleLabel: `${showUnused ? '☑' : '☐'} ${tConsole(locale, 'map.unusedParts')} (${unusedCount})`,
    mapStatsLabel,
    viewModeOptions,
    depthOptions: inspector.depthOptions,
    inspectorKindLabel: inspector.kindLabel,
    inspectorTitle: inspector.title,
    inspectorTitleMono: inspector.titleMono,
    inspectorAddress: inspector.address,
    inspectorLocation: inspector.location,
    inspectorDescription: inspector.description,
    inspectorContractRows: inspector.contractRows,
    inspectorIncoming: inspector.incoming,
    inspectorOutgoing: inspector.outgoing,
    inspectorUsedBy: inspector.usedBy,
    inspectorDepth: inspector.depth,
    inspectorDepthOptions: inspector.depthOptions,
    inspectorHasContract: inspector.contractRows.length > 0,
    inspectorHasIncoming: inspector.incoming.length > 0,
    inspectorHasOutgoing: inspector.outgoing.length > 0,
    inspectorHasUsedBy: inspector.usedBy.length > 0,
    inspector
  }
}

export default defineDerive({
  reads: ['session', 'ui', 'catalog'],
  compute: 'computeProjectMapView'
})
