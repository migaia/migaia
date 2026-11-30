/** Pure graph traversal and contract-row helpers for studio graph projections. */
import type { IEdge, IGraphTargetOption, IState } from '../helpers/types.ts'
import type { IAgentActivityItem } from './types-ext.ts'

/** Node entry matching `graphics:graph-map-3d`'s `IGraph3dNode` contract. */
export type IMapNode = {
  readonly id: string
  readonly kind: string
  readonly label: string
}

/** Edge entry matching `graphics:graph-map-3d`'s `IGraph3dEdge` contract. */
export type IMapEdge = {
  readonly from: string
  readonly to: string
  readonly kind: string
}

/** Relation item matching `TianshuGraphInspector`'s `ITianshuGraphRelationItem`. */
export type IInspectorRelation = {
  readonly id: string
  readonly label: string
  readonly edgeKind: string
}

/** Contract row matching `TianshuGraphInspector`'s `ITianshuContractRow`. */
export type IContractRow = {
  readonly key: string
  readonly value: string
}

/** Kind chip matching `TianshuGraphToolbar`'s `ITianshuGraphKindChip`. */
export type IKindChip = {
  readonly id: string
  readonly label: string
  readonly count: number
  readonly active: boolean
}

/** Fixed depth options for Obsidian-like local graph depth (`1 | 2 | 3`). */
export const STUDIO_GRAPH_DEPTH_OPTIONS = [
  { value: '1', label: '1' },
  { value: '2', label: '2' },
  { value: '3', label: '3' }
] as const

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

/** Computes connected trace (outgoing) and impact (incoming) node ids in O(V + E) from `seed`. */
export function collectTraceAndImpact(seed: string, edges: readonly IEdge[]): string[] {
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

/** Builds contract summary rows from the scanned unit matching `selected`. */
export function buildContractRows(
  selected: {
    readonly kind: string
    readonly id: string
    readonly path: string
    readonly material?: string
  },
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

/** Empty graph projection returned while project state is loading. */
export function emptyGraphView(ui: {
  readonly graphDepth: number
  readonly agentTrail: readonly string[]
  readonly agentPulse: readonly string[]
  readonly agentFocus: readonly string[]
  readonly agentActivity: readonly IAgentActivityItem[]
  readonly resolvedTheme: 'dark' | 'light'
}) {
  return {
    targets: [] as IGraphTargetOption[],
    selectedValue: '',
    outputText: '(loading graph…)',
    mapGraph: { nodes: [] as IMapNode[], edges: [] as IMapEdge[] },
    mapSelection: '',
    mapHighlight: [] as string[],
    mapFocus: ui.agentFocus,
    mapTrail: ui.agentTrail,
    mapPulse: ui.agentPulse,
    mapTheme: ui.resolvedTheme,
    agentActivity: ui.agentActivity,
    toolbarKinds: [] as IKindChip[],
    toolbarCountLabel: '0 · 0',
    depthStr: String(ui.graphDepth),
    depthOptions: STUDIO_GRAPH_DEPTH_OPTIONS,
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
