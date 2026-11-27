/**
 * Graph tab projection: builds queryable unit options, `graphics:graph-map-3d` data,
 * `shadcn:tianshu-graph-toolbar` chips & count, `shadcn:tianshu-graph-inspector` contract/relations
 * & depth options, bidirectional selection, hover trace/impact lighting, and live agent activity.
 */
import { defineDerive } from '@migaia/part-host'
import type { IAgentActivityItem } from '../stores/ui.ts'
import type { IEdge, IGraphTargetOption, IPage, IState } from '../types.ts'

/** Node entry matching `graphics:graph-map-3d`'s `IGraph3dNode` contract. */
type IMapNode = {
  readonly id: string
  readonly kind: string
  readonly label: string
}

/** Edge entry matching `graphics:graph-map-3d`'s `IGraph3dEdge` contract. */
type IMapEdge = {
  readonly from: string
  readonly to: string
  readonly kind: string
}

/** Relation item matching `TianshuGraphInspector`'s `ITianshuGraphRelationItem`. */
type IInspectorRelation = {
  readonly id: string
  readonly label: string
  readonly edgeKind: string
}

/** Contract row matching `TianshuGraphInspector`'s `ITianshuContractRow`. */
type IContractRow = {
  readonly key: string
  readonly value: string
}

/** Kind chip matching `TianshuGraphToolbar`'s `ITianshuGraphKindChip`. */
type IKindChip = {
  readonly id: string
  readonly label: string
  readonly count: number
  readonly active: boolean
}

/** Fixed depth options for Obsidian-like local graph depth (`1 | 2 | 3`). */
const DEPTH_OPTIONS = [
  { value: '1', label: '1' },
  { value: '2', label: '2' },
  { value: '3', label: '3' }
] as const

/** Computes connected trace (outgoing) and impact (incoming) node ids in O(V + E) from `seed`. */
function collectTraceAndImpact(seed: string, edges: readonly IEdge[]): string[] {
  if (seed === '') return []
  const outgoing = new Map<string, string[]>()
  const incoming = new Map<string, string[]>()
  for (const edge of edges) {
    let outList = outgoing.get(edge.from)
    if (outList === undefined) {
      outList = []
      outgoing.set(edge.from, outList)
    }
    outList.push(edge.to)
    let inList = incoming.get(edge.to)
    if (inList === undefined) {
      inList = []
      incoming.set(edge.to, inList)
    }
    inList.push(edge.from)
  }
  const visited = new Set<string>([seed])
  walkDirection(seed, outgoing, visited)
  walkDirection(seed, incoming, visited)
  return [...visited]
}

/** Iterative BFS along `adj` from `seed`, inserting reachable keys into `visited` in O(V + E). */
function walkDirection(
  seed: string,
  adj: ReadonlyMap<string, readonly string[]>,
  visited: Set<string>
): void {
  const queue: string[] = [seed]
  const seen = new Set<string>([seed])
  let cursor = 0
  while (cursor < queue.length) {
    const current = queue[cursor] as string
    cursor += 1
    const neighbors = adj.get(current)
    if (neighbors === undefined) continue
    for (const next of neighbors) {
      if (seen.has(next)) continue
      seen.add(next)
      visited.add(next)
      queue.push(next)
    }
  }
}

/** Builds contract summary rows from the scanned unit matching `selected`. */
function buildContractRows(
  selected: { readonly kind: string; readonly id: string; readonly path: string; readonly material?: string },
  state: IState
): IContractRow[] {
  const rows: IContractRow[] = [
    { key: 'kind', value: selected.kind },
    { key: 'path', value: selected.path }
  ]
  if (selected.material) rows.push({ key: 'material', value: selected.material })
  const unit = state.units.find((u) => u.kind === selected.kind && u.id === selected.id)
  if (unit?.origin) rows.push({ key: 'origin', value: unit.origin })
  if (unit?.source) rows.push({ key: 'source', value: unit.source })
  return rows
}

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
  const {
    queryKind,
    queryId,
    graphHovered,
    graphSearch,
    graphKinds,
    graphDepth,
    agentTrail,
    agentPulse,
    agentFocus,
    agentActivity,
    resolvedTheme
  } = stores.ui

  if (!graph || !state) {
    return {
      targets: [] as IGraphTargetOption[],
      selectedValue: '',
      outputText: '(loading graph…)',
      mapGraph: { nodes: [] as IMapNode[], edges: [] as IMapEdge[] },
      mapSelection: '',
      mapHighlight: [] as string[],
      mapFocus: agentFocus,
      mapTrail: agentTrail,
      mapPulse: agentPulse,
      mapTheme: resolvedTheme,
      agentActivity,
      toolbarKinds: [] as IKindChip[],
      toolbarCountLabel: '0 · 0',
      depthStr: String(graphDepth),
      depthOptions: DEPTH_OPTIONS,
      inspectorKind: '',
      inspectorTitle: '',
      inspectorAddress: '',
      inspectorLocation: '',
      inspectorContractRows: [] as IContractRow[],
      inspectorIncoming: [] as IInspectorRelation[],
      inspectorOutgoing: [] as IInspectorRelation[],
      inspectorUsedBy: [] as IInspectorRelation[]
    }
  }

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

  const mapEdges: IMapEdge[] = graph.edges.map((e) => ({
    from: e.from,
    to: e.to,
    kind: e.type
  }))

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
    .map((e) => ({
      id: e.from,
      label: nodeByKey.get(e.from)?.id ?? e.from,
      edgeKind: e.type
    }))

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
    'ui.resolvedTheme'
  ],
  compute: 'computeGraphView'
})
