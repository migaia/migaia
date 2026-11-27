/**
 * Deterministic O(V + E) layered 3D Fibonacci-shell layout and O(V + E) BFS local-graph filter for
 * `graphics:graph-map-3d`. Uses server-precomputed `(x, y, z)` coordinates when provided.
 */
import type {
  IGraph3dData,
  IGraph3dLayout,
  IGraph3dLayoutEdge,
  IGraph3dLayoutNode,
  IGraph3dNode
} from './types.ts'

/** Compile-time fixed shell assignment by metadata kind (0 = pivot, 1..3 = concentric 3D shells). */
const SHELL_BY_KIND: Readonly<Record<string, number>> = {
  project: 0,
  page: 1,
  node: 1,
  part: 1,
  fragment: 1,
  slot: 1,
  layout: 1,
  store: 2,
  derive: 2,
  model: 2,
  context: 2,
  resource: 3,
  effect: 3,
  hook: 3,
  helper: 3,
  event: 3,
  errors: 3,
  messages: 3,
  theme: 3
}

/** Compile-time fixed number of concentric shells (0..3). */
const SHELL_COUNT = 4

/** Concentric 3D shell radii in world units. */
const SHELL_RADII: readonly number[] = [0, 34, 62, 90]

/** Golden angle in radians for uniform O(n) Fibonacci sphere distribution. */
const GOLDEN_ANGLE = Math.PI * (3 - Math.sqrt(5))

/** Maps a metadata node kind to its concentric shell `[0..3]`. */
function shellForKind(kind: string): number {
  return SHELL_BY_KIND[kind] ?? 3
}

/** Computes world-space sphere radius for a node based on weight and graph size. */
function nodeRadiusFor(weight: number | undefined, total: number): number {
  const base = total >= 300 ? 1.5 : total >= 80 ? 2.1 : 2.8
  if (weight === undefined || !Number.isFinite(weight) || weight <= 0) return base
  return Math.min(base + 1.8, base + Math.log2(1 + weight) * 0.45)
}

/** Returns true when every node already carries finite precomputed `(x, y, z)` coordinates. */
function hasPrecomputed3d(nodes: readonly IGraph3dNode[]): boolean {
  if (nodes.length === 0) return false
  for (const n of nodes) {
    if (
      typeof n.x !== 'number' ||
      typeof n.y !== 'number' ||
      typeof n.z !== 'number' ||
      !Number.isFinite(n.x) ||
      !Number.isFinite(n.y) ||
      !Number.isFinite(n.z)
    ) {
      return false
    }
  }
  return true
}

/**
 * Computes a deterministic O(V + E) 3D shell layout around `(0, 0, 0)` without sorting growable
 * collections. Preserves server-precomputed coordinates when present.
 */
export function compute3dShellLayout(graph: IGraph3dData | undefined): IGraph3dLayout {
  const rawNodes = graph?.nodes ?? []
  const rawEdges = graph?.edges ?? []
  const nodes: IGraph3dLayoutNode[] = []
  const indexById = new Map<string, number>()

  if (hasPrecomputed3d(rawNodes)) {
    for (const item of rawNodes) {
      indexById.set(item.id, nodes.length)
      nodes.push({
        id: item.id,
        kind: item.kind,
        label: item.label,
        address: item.address ?? item.id,
        x: item.x!,
        y: item.y!,
        z: item.z!,
        radius: nodeRadiusFor(item.weight, rawNodes.length),
        shell: shellForKind(item.kind)
      })
    }
  } else {
    /** Fixed 4-shell buckets populated in one O(V) pass. */
    const buckets: IGraph3dNode[][] = [[], [], [], []]
    for (const item of rawNodes) {
      buckets[shellForKind(item.kind)].push(item)
    }
    for (let shell = 0; shell < SHELL_COUNT; shell += 1) {
      const group = buckets[shell]
      const count = group.length
      if (count === 0) continue
      const baseR = shell === 0 ? (count === 1 ? 0 : 12) : SHELL_RADII[shell]
      for (let i = 0; i < count; i += 1) {
        const item = group[i]
        const yNorm = count === 1 ? 0 : 1 - ((i + 0.5) / count) * 2
        const radial = Math.sqrt(Math.max(0, 1 - yNorm * yNorm))
        const theta = GOLDEN_ANGLE * i + shell * 0.7
        const x = Math.cos(theta) * radial * baseR
        const y = yNorm * baseR * 0.72
        const z = Math.sin(theta) * radial * baseR
        indexById.set(item.id, nodes.length)
        nodes.push({
          id: item.id,
          kind: item.kind,
          label: item.label,
          address: item.address ?? item.id,
          x,
          y,
          z,
          radius: nodeRadiusFor(item.weight, rawNodes.length),
          shell
        })
      }
    }
  }

  /** Resolved edges and undirected neighbour lists built in one O(E) pass. */
  const edges: IGraph3dLayoutEdge[] = []
  const neighborLists = new Map<string, string[]>()
  for (const edge of rawEdges) {
    const fromIndex = indexById.get(edge.from)
    const toIndex = indexById.get(edge.to)
    if (fromIndex === undefined || toIndex === undefined) continue
    edges.push({
      fromIndex,
      toIndex,
      fromId: edge.from,
      toId: edge.to,
      kind: edge.kind
    })
    const fList = neighborLists.get(edge.from)
    if (fList === undefined) neighborLists.set(edge.from, [edge.to])
    else fList.push(edge.to)
    const tList = neighborLists.get(edge.to)
    if (tList === undefined) neighborLists.set(edge.to, [edge.from])
    else tList.push(edge.from)
  }

  return { nodes, edges, indexById, neighbors: neighborLists }
}

/** Filtered visibility view produced in O(V + E) for search, kind filters, and local-graph BFS. */
export type IGraph3dVisibility = {
  readonly visibleNodeIds: ReadonlySet<string>
  readonly visibleEdges: readonly IGraph3dLayoutEdge[]
}

/**
 * Computes visible node IDs and edges for `localGraphDepth` (1..3 BFS using an O(V) queue cursor),
 * `kindFilters`, and `searchQuery` in O(V + E).
 */
export function computeGraph3dVisibility(
  layout: IGraph3dLayout,
  selection: string | undefined,
  localGraphDepth: number | undefined,
  kindFilters: readonly string[] | undefined,
  searchQuery: string | undefined
): IGraph3dVisibility {
  const allowedKinds =
    kindFilters !== undefined && kindFilters.length > 0 ? new Set(kindFilters) : null
  const query = searchQuery?.trim().toLowerCase() ?? ''
  const depth =
    localGraphDepth !== undefined && localGraphDepth > 0 && selection !== undefined
      ? Math.min(3, Math.floor(localGraphDepth))
      : 0

  /** Candidate IDs restricted by BFS depth when local-graph mode is active. */
  let localSet: Set<string> | null = null
  if (depth > 0 && selection !== undefined && layout.indexById.has(selection)) {
    localSet = new Set<string>([selection])
    const queueIds: string[] = [selection]
    const queueDepths: number[] = [0]
    let cursor = 0
    while (cursor < queueIds.length) {
      const curId = queueIds[cursor]
      const curDepth = queueDepths[cursor]
      cursor += 1
      if (curDepth >= depth) continue
      const adj = layout.neighbors.get(curId)
      if (adj === undefined) continue
      for (const nextId of adj) {
        if (localSet.has(nextId)) continue
        localSet.add(nextId)
        queueIds.push(nextId)
        queueDepths.push(curDepth + 1)
      }
    }
  }

  const visibleNodeIds = new Set<string>()
  for (const node of layout.nodes) {
    if (localSet !== null && !localSet.has(node.id)) continue
    if (allowedKinds !== null && !allowedKinds.has(node.kind)) continue
    if (
      query !== '' &&
      !node.label.toLowerCase().includes(query) &&
      !node.id.toLowerCase().includes(query) &&
      !node.address.toLowerCase().includes(query)
    ) {
      continue
    }
    visibleNodeIds.add(node.id)
  }

  const visibleEdges: IGraph3dLayoutEdge[] = []
  for (const edge of layout.edges) {
    if (visibleNodeIds.has(edge.fromId) && visibleNodeIds.has(edge.toId)) {
      visibleEdges.push(edge)
    }
  }

  return { visibleNodeIds, visibleEdges }
}
