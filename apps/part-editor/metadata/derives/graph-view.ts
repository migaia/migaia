/**
 * Graph tab projection: builds queryable unit options, `graphics:graph-map-3d` data,
 * `shadcn:tianshu-graph-toolbar` chips & count, `shadcn:tianshu-graph-inspector` contract/relations
 * & depth options, bidirectional selection, hover trace/impact lighting, and live agent activity.
 */
import { defineDerive, normalizeUiLocale } from '@migaia/part-host'
import { buildGraphNodeIndex } from '../helpers/graph-index.ts'
import {
  buildContractRows,
  collectTraceAndImpact,
  DEPTH_OPTIONS,
  emptyGraphView,
  localizeGraphKind,
  type IMapEdge
} from '../helpers/graph-projection.ts'
import { formatGraphSummary, mapInspectorRelations } from '../helpers/graph-relations.ts'
import { studioMessages } from '../messages/studio.ts'
import type { IAgentActivityItem } from '../stores/ui.ts'
import type { IPage, IState } from '../types.ts'

/** Projects 3D graph data, toolbar chips, Obsidian inspector fields, and agent activity. */
export function computeGraphView(stores: {
  readonly project: { readonly state: IState | undefined }
  readonly draft: { readonly selected: string | undefined; readonly page: IPage | undefined }
  readonly ui: {
    readonly queryKind: string
    readonly queryId: string
    readonly graphHovered: string
    readonly graphSearch: string
    readonly graphKinds: readonly string[]
    readonly graphDepth: number
    readonly agentTrail: readonly string[]
    readonly agentPulse: readonly string[]
    readonly agentFocus: readonly string[]
    readonly agentActivity: readonly IAgentActivityItem[]
    readonly resolvedTheme: 'dark' | 'light'
    readonly locale?: 'en' | 'zh'
  }
}) {
  const state = stores.project.state
  const graph = state?.graph
  const {
    queryKind,
    queryId,
    graphHovered,
    graphKinds,
    graphDepth,
    agentTrail,
    agentPulse,
    agentFocus,
    agentActivity,
    resolvedTheme
  } = stores.ui
  const locale = normalizeUiLocale(stores.ui.locale)
  const catalog = studioMessages[locale]

  if (!graph || !state) return emptyGraphView(stores.ui)

  const { nodeByKey, displayByKey, mapNodes, targets, toolbarKinds } = buildGraphNodeIndex(
    state,
    graphKinds,
    locale
  )
  const mapEdges: IMapEdge[] = graph.edges.map((e) => ({ from: e.from, to: e.to, kind: e.type }))
  const key = `${queryKind}:${queryId}`
  const pageId = stores.draft.page?.id
  const draftNodeKey =
    stores.draft.selected !== undefined && pageId !== undefined
      ? `node:${pageId}/${stores.draft.selected}`
      : undefined
  const mapSelection =
    draftNodeKey !== undefined && nodeByKey.has(draftNodeKey)
      ? draftNodeKey
      : nodeByKey.has(key)
        ? key
        : (mapNodes[0]?.id ?? '')
  const mapHighlight = collectTraceAndImpact(graphHovered, graph.edges)

  const inspectedNode = nodeByKey.get(mapSelection) ?? nodeByKey.get(key)
  const inspectedKey = inspectedNode?.key ?? key
  const inspectedDisplay = inspectedNode ? displayByKey.get(inspectedNode.key) : undefined
  const outEdges = graph.edges.filter((e) => e.from === inspectedKey)
  const inEdges = graph.edges.filter((e) => e.to === inspectedKey)
  const usedByEdges = inEdges.filter(
    (e) => e.from.startsWith('page:') || e.from.startsWith('node:')
  )
  const inspectedLabel = inspectedDisplay?.label ?? inspectedNode?.id ?? ''

  return {
    targets,
    selectedValue: nodeByKey.has(key) ? key : (targets[0]?.value ?? ''),
    outputText: formatGraphSummary(inspectedNode, inspectedLabel, key, outEdges, inEdges, catalog),
    mapGraph: { nodes: mapNodes, edges: mapEdges },
    mapSelection,
    mapPointDisabled: mapSelection === '',
    mapHighlight,
    mapFocus: agentFocus,
    mapTrail: agentTrail,
    mapPulse: agentPulse,
    mapTheme: resolvedTheme,
    agentActivity,
    toolbarKinds,
    hasToolbarKinds: toolbarKinds.length > 0,
    toolbarCountLabel: `${mapNodes.length} · ${mapEdges.length}`,
    depthStr: String(graphDepth),
    depthOptions: DEPTH_OPTIONS,
    inspectorKind: inspectedNode ? localizeGraphKind(inspectedNode.kind, locale) : '',
    inspectorTitle: inspectedLabel,
    inspectorTitleMono: inspectedDisplay ? !inspectedDisplay.hasTitle : false,
    inspectorAddress: inspectedNode?.key ?? '',
    inspectorLocation: inspectedNode?.path ?? '',
    inspectorContractRows: inspectedNode ? buildContractRows(inspectedNode, state, locale) : [],
    inspectorIncoming: mapInspectorRelations(inEdges, 'from', displayByKey, nodeByKey),
    inspectorOutgoing: mapInspectorRelations(outEdges, 'to', displayByKey, nodeByKey),
    inspectorUsedBy: mapInspectorRelations(usedByEdges, 'from', displayByKey, nodeByKey),
    inspectorHasContract: inspectedNode !== undefined,
    inspectorHasIncoming: inEdges.length > 0,
    inspectorHasOutgoing: outEdges.length > 0,
    inspectorHasUsedBy: usedByEdges.length > 0
  }
}

export default defineDerive({
  reads: [
    'project.state',
    'draft.selected',
    'draft.page',
    'ui.queryKind',
    'ui.queryId',
    'ui.graphHovered',
    'ui.graphSearch',
    'ui.graphKinds',
    'ui.graphDepth',
    'ui.agentTrail',
    'ui.agentPulse',
    'ui.agentFocus',
    'ui.agentActivity',
    'ui.resolvedTheme',
    'ui.locale'
  ],
  compute: 'computeGraphView'
})
