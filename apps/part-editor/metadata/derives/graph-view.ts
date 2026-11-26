/**
 * Graph tab projection: builds queryable unit options, formats the O(V+E) neighbourhood report,
 * and projects the full `graphics:graph-map` data, bidirectional selection, hover trace/impact
 * highlight set, and live agent trail/pulse/focus state.
 */
import { defineDerive } from '@migaia/part-host'
import type { IAgentActivityItem } from '../stores/ui.ts'
import type { IEdge, IGraphTargetOption, IPage, IState } from '../types.ts'

/** Node entry matching `graphics:graph-map`'s `IGraphMapNode` contract. */
type IMapNode = {
  readonly id: string
  readonly kind: string
  readonly label: string
}

/** Edge entry matching `graphics:graph-map`'s `IGraphMapEdge` contract. */
type IMapEdge = {
  readonly from: string
  readonly to: string
  readonly kind: string
}

/** Computes connected trace (outgoing) and impact (incoming) node ids in O(V + E) from `seed`. */
function collectTraceAndImpact(seed: string, edges: readonly IEdge[]): string[] {
  if (seed === '') return []
  /** Forward adjacency list keyed by source node key. */
  const outgoing = new Map<string, string[]>()
  /** Reverse adjacency list keyed by target node key. */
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
  /** Visited node set covering both trace and impact directions. */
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
  /** Queue of node keys to visit using an O(1) cursor (no `shift`). */
  const queue: string[] = [seed]
  /** Local visited set so forward/backward walks remain independent. */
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

/** Projects graph target options, `graphics:graph-map` props, and formatted neighbourhood output. */
export function computeGraphView(stores: {
  readonly project: { readonly state: IState | undefined }
  readonly draft: { readonly selected: string | undefined; readonly page: IPage | undefined }
  readonly ui: {
    readonly queryKind: string
    readonly queryId: string
    readonly graphHovered: string
    readonly agentTrail: readonly string[]
    readonly agentPulse: readonly string[]
    readonly agentFocus: readonly string[]
    readonly agentActivity: readonly IAgentActivityItem[]
    readonly resolvedTheme: 'dark' | 'light'
  }
}) {
  const graph = stores.project.state?.graph
  const { queryKind, queryId, graphHovered, agentTrail, agentPulse, agentFocus, agentActivity, resolvedTheme } =
    stores.ui
  if (!graph) {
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
      agentActivity
    }
  }

  const targets: IGraphTargetOption[] = []
  const nodeByKey = new Map<string, (typeof graph.nodes)[number]>()
  const mapNodes: IMapNode[] = []
  for (const n of graph.nodes) {
    nodeByKey.set(n.key, n)
    mapNodes.push({ id: n.key, kind: n.kind, label: n.id })
    if (n.kind !== 'node') targets.push({ value: `${n.kind}:${n.id}`, label: `${n.kind}:${n.id}` })
  }
  const mapEdges: IMapEdge[] = graph.edges.map((e) => ({
    from: e.from,
    to: e.to,
    kind: e.type
  }))

  const key = `${queryKind}:${queryId}`
  /** Bidirectional selection: prefer canvas/outline selected page node when present in the graph. */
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
  /** Highlight set lit on hover (node's trace + impact). */
  const mapHighlight = collectTraceAndImpact(graphHovered, graph.edges)

  const selected = nodeByKey.get(key)
  if (!selected) {
    const first = targets[0]
    return {
      targets,
      selectedValue: first?.value ?? '',
      outputText: `Not found: ${key}`,
      mapGraph: { nodes: mapNodes, edges: mapEdges },
      mapSelection,
      mapHighlight,
      mapFocus: agentFocus,
      mapTrail: agentTrail,
      mapPulse: agentPulse,
      mapTheme: resolvedTheme,
      agentActivity
    }
  }

  const outEdges = graph.edges.filter((e) => e.from === key)
  const inEdges = graph.edges.filter((e) => e.to === key)
  const lines = [
    `${selected.kind} "${selected.id}"  (${selected.path}${selected.material ? ` · ${selected.material}` : ''})`,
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

  return {
    targets,
    selectedValue: key,
    outputText: lines.join('\n'),
    mapGraph: { nodes: mapNodes, edges: mapEdges },
    mapSelection,
    mapHighlight,
    mapFocus: agentFocus,
    mapTrail: agentTrail,
    mapPulse: agentPulse,
    mapTheme: resolvedTheme,
    agentActivity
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
    'ui.agentTrail',
    'ui.agentPulse',
    'ui.agentFocus',
    'ui.agentActivity',
    'ui.resolvedTheme'
  ],
  compute: 'computeGraphView'
})
