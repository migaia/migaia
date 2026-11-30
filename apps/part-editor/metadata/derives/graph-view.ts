/**
 * Graph tab projection: builds queryable unit options, `graphics:graph-map-3d` data,
 * `shadcn:tianshu-graph-toolbar` chips & count, `shadcn:tianshu-graph-inspector` contract/relations
 * & depth options, bidirectional selection, hover trace/impact lighting, and live agent activity.
 */
import { defineDerive } from '@migaia/part-host'
import {
  buildContractRows,
  collectTraceAndImpact,
  DEPTH_OPTIONS,
  emptyGraphView,
  type IInspectorRelation,
  type IKindChip,
  type IMapEdge,
  type IMapNode
} from '../helpers/graph-projection.ts'
import type { IAgentActivityItem } from '../stores/ui.ts'
import type { IGraphTargetOption, IPage, IState } from '../types.ts'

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
  }
}) {
  const state = stores.project.state
  const graph = state?.graph
  const { queryKind, queryId, graphHovered, graphKinds, graphDepth, agentTrail, agentPulse, agentFocus, agentActivity, resolvedTheme } = stores.ui

  if (!graph || !state) return emptyGraphView(stores.ui)

  const targets: IGraphTargetOption[] = []
  const nodeByKey = new Map<string, (typeof graph.nodes)[number]>()
  const kindCounts = new Map<string, number>()
  const mapNodes: IMapNode[] = []

  for (const n of graph.nodes) {
    nodeByKey.set(n.key, n)
    kindCounts.set(n.kind, (kindCounts.get(n.kind) ?? 0) + 1)
    mapNodes.push({ id: n.key, kind: n.kind, label: n.id })
    if (n.kind !== 'node') targets.push({ value: `${n.kind}:${n.id}`, label: `${n.kind}:${n.id}` })
  }

  const activeKindSet = new Set(graphKinds)
  const toolbarKinds: IKindChip[] = []
  for (const [kind, count] of kindCounts) {
    toolbarKinds.push({ id: kind, label: kind, count, active: activeKindSet.has(kind) })
  }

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
  const outEdges = graph.edges.filter((e) => e.from === inspectedKey)
  const inEdges = graph.edges.filter((e) => e.to === inspectedKey)

  const inspectorOutgoing: IInspectorRelation[] = outEdges.map((e) => ({
    id: e.to,
    label: nodeByKey.get(e.to)?.id ?? e.to,
    edgeKind: e.type
  }))
  const inspectorIncoming: IInspectorRelation[] = inEdges.map((e) => ({
    id: e.from,
    label: nodeByKey.get(e.from)?.id ?? e.from,
    edgeKind: e.type
  }))
  const inspectorUsedBy: IInspectorRelation[] = inEdges
    .filter((e) => e.from.startsWith('page:') || e.from.startsWith('node:'))
    .map((e) => ({ id: e.from, label: nodeByKey.get(e.from)?.id ?? e.from, edgeKind: e.type }))

  const lines = inspectedNode
    ? [
        `${inspectedNode.kind} "${inspectedNode.id}"  (${inspectedNode.path}${inspectedNode.material ? ` · ${inspectedNode.material}` : ''})`,
        '',
        `Outgoing (${outEdges.length}):`,
        ...(outEdges.length > 0
          ? outEdges.map((e) => `  --[${e.type}${e.label ? `:${e.label}` : ''}]--> ${e.to}`)
          : ['  (none)']),
        '',
        `Incoming (${inEdges.length}):`,
        ...(inEdges.length > 0
          ? inEdges.map((e) => `  <--[${e.type}${e.label ? `:${e.label}` : ''}]-- ${e.from}`)
          : ['  (none)'])
      ]
    : [`Not found: ${key}`]

  return {
    targets,
    selectedValue: nodeByKey.has(key) ? key : (targets[0]?.value ?? ''),
    outputText: lines.join('\n'),
    mapGraph: { nodes: mapNodes, edges: mapEdges },
    mapSelection,
    mapHighlight,
    mapFocus: agentFocus,
    mapTrail: agentTrail,
    mapPulse: agentPulse,
    mapTheme: resolvedTheme,
    agentActivity,
    toolbarKinds,
    toolbarCountLabel: `${mapNodes.length} · ${mapEdges.length}`,
    depthStr: String(graphDepth),
    depthOptions: DEPTH_OPTIONS,
    inspectorKind: inspectedNode?.kind ?? '',
    inspectorTitle: inspectedNode?.id ?? '',
    inspectorAddress: inspectedNode?.key ?? '',
    inspectorLocation: inspectedNode?.path ?? '',
    inspectorContractRows: inspectedNode ? buildContractRows(inspectedNode, state) : [],
    inspectorIncoming,
    inspectorOutgoing,
    inspectorUsedBy
  }
}

export default defineDerive({
  reads: [
    'project.state', 'draft.selected', 'draft.page',
    'ui.queryKind', 'ui.queryId', 'ui.graphHovered', 'ui.graphSearch', 'ui.graphKinds', 'ui.graphDepth',
    'ui.agentTrail', 'ui.agentPulse', 'ui.agentFocus', 'ui.agentActivity', 'ui.resolvedTheme'
  ],
  compute: 'computeGraphView'
})
