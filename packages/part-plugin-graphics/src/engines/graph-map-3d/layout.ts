/**
 * Deterministic O(V + E) layered 3D Fibonacci-shell layout and O(V + E) BFS local-graph filter for
 * `graphics:graph-map-3d`. Uses server-precomputed `(x, y, z)` coordinates when provided.
 */
import { GRAPH3D_RULES, layerByKind, type IGraph3dRules } from './rules.ts'
import type {
  IGraph3dData,
  IGraph3dLayout,
  IGraph3dLayoutEdge,
  IGraph3dLayoutNode,
  IGraph3dNode
} from './types.ts'

/** Layer rules of a map. */
type ILayerRules = IGraph3dRules['layers']

/** Golden angle in radians for uniform O(n) Fibonacci sphere distribution. */
const GOLDEN_ANGLE = Math.PI * (3 - Math.sqrt(5))

/** Most layouts kept for one set of layer rules. */
const MAX_LAYOUT_CACHE = 16

/** Layouts by content hash, kept apart for each set of layer rules. */
const LAYOUT_CACHE = new WeakMap<object, Map<string, IGraph3dLayout>>()

/** Cached layouts computed with `layers`. */
function cacheOf(layers: ILayerRules): Map<string, IGraph3dLayout> {
  const known = LAYOUT_CACHE.get(layers)
  if (known !== undefined) return known
  const cache = new Map<string, IGraph3dLayout>()
  LAYOUT_CACHE.set(layers, cache)
  return cache
}

/** Maps a metadata node kind to its layer; a kind the rules do not list goes to the outermost. */
function shellForKind(kind: string, layers: ILayerRules): number {
  return layerByKind(layers).get(kind) ?? layers.kinds.length - 1
}

/** Deterministic angular sector offset per kind so same-kind nodes cluster cleanly on each shell. */
function kindSectorOffset(kind: string): number {
  let h = 2166136261
  for (let i = 0; i < kind.length; i += 1) {
    h ^= kind.charCodeAt(i)
    h = Math.imul(h, 16777619)
  }
  return ((h >>> 0) % 360) * (Math.PI / 180)
}

/** Base node radius for a graph of `total` nodes: the first size the count reaches. */
function baseRadius(total: number, layers: ILayerRules): number {
  // The size list is authored in a rules unit, so its length does not grow with the graph.
  for (const size of layers.node.sizes) if (total >= size.from) return size.radius
  return layers.node.sizes.at(-1)?.radius ?? 1
}

/** Computes world-space sphere radius for a node based on degree, weight, and graph size. */
function nodeRadiusFor(
  degree: number,
  weight: number | undefined,
  base: number,
  layers: ILayerRules
): number {
  const signal = Math.max(degree, weight !== undefined && Number.isFinite(weight) ? weight : 0)
  if (signal <= 0) return base
  return base + Math.min(layers.node.maxGrowth, Math.log2(1 + signal) * layers.node.growth)
}

/** Folds a UTF-16 string into an FNV-1a 32-bit running hash in O(len). */
function mixFnv1a(hash: number, text: string): number {
  let h = hash
  for (let i = 0; i < text.length; i += 1) {
    h ^= text.charCodeAt(i)
    h = Math.imul(h, 16777619)
  }
  return h
}

/** Computes an O(V + E) deterministic FNV-1a content hash for a graph input. */
export function hashGraph3d(graph: IGraph3dData | undefined): string {
  const rawNodes = graph?.nodes ?? []
  const rawEdges = graph?.edges ?? []
  let h = mixFnv1a(2166136261, `${rawNodes.length}:${rawEdges.length}`)
  for (const n of rawNodes) {
    h = mixFnv1a(h, `|${n.id}:${n.kind}:${n.x ?? ''},${n.y ?? ''},${n.z ?? ''}:${n.weight ?? ''}`)
  }
  for (const e of rawEdges) {
    h = mixFnv1a(h, `>${e.from}:${e.to}:${e.kind}`)
  }
  return (h >>> 0).toString(16)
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
 * Computes a deterministic O(V + E) 3D shell/cluster layout around `(0, 0, 0)` with minimum node
 * separation and content-hash caching, without sorting growable collections.
 */
export function compute3dShellLayout(
  graph: IGraph3dData | undefined,
  layers: ILayerRules = GRAPH3D_RULES.layers
): IGraph3dLayout {
  const cacheKey = hashGraph3d(graph)
  /** Layouts computed with the same layer rules. */
  const cache = cacheOf(layers)
  const cached = cache.get(cacheKey)
  if (cached !== undefined) return cached

  const rawNodes = graph?.nodes ?? []
  const rawEdges = graph?.edges ?? []

  /** Precompute undirected node degrees in one O(E) pass for degree-based sizing. */
  const degreeById = new Map<string, number>()
  for (const edge of rawEdges) {
    degreeById.set(edge.from, (degreeById.get(edge.from) ?? 0) + 1)
    degreeById.set(edge.to, (degreeById.get(edge.to) ?? 0) + 1)
  }

  /** Radius of a node without relations. */
  const base = baseRadius(rawNodes.length, layers)
  const nodes: IGraph3dLayoutNode[] = []
  const indexById = new Map<string, number>()

  if (hasPrecomputed3d(rawNodes)) {
    for (const item of rawNodes) {
      const degree = degreeById.get(item.id) ?? 0
      indexById.set(item.id, nodes.length)
      nodes.push({
        id: item.id,
        kind: item.kind,
        label: item.label,
        address: item.address ?? item.id,
        x: item.x!,
        y: item.y!,
        z: item.z!,
        radius: nodeRadiusFor(degree, item.weight, base, layers),
        shell: shellForKind(item.kind, layers),
        degree
      })
    }
  } else {
    /** One bucket per layer, grouped by kind for clustered distribution in O(V). */
    const shellKinds = layers.kinds.map(() => new Map<string, IGraph3dNode[]>())
    for (const item of rawNodes) {
      const shell = shellForKind(item.kind, layers)
      const byKind = shellKinds[shell]
      const list = byKind.get(item.kind)
      if (list === undefined) byKind.set(item.kind, [item])
      else list.push(item)
    }
    /** Radius of the shell placed last. */
    let innerRadius = 0
    for (let shell = 0; shell < shellKinds.length; shell += 1) {
      const byKind = shellKinds[shell]
      let shellCount = 0
      for (const list of byKind.values()) shellCount += list.length
      if (shellCount === 0) continue
      /** Ensure minimum surface area per node so spheres never collapse into one overlapping ball. */
      const minRadiusForSeparation = Math.sqrt(shellCount * layers.room)
      const baseR =
        shell === 0
          ? shellCount === 1
            ? 0
            : Math.max(layers.crowdedCentre, minRadiusForSeparation * 0.5)
          : Math.max(layers.radii[shell] ?? 0, innerRadius + layers.gap, minRadiusForSeparation)
      innerRadius = baseR
      let globalIdx = 0
      for (const [kind, group] of byKind) {
        const sectorShift = kindSectorOffset(kind)
        for (let i = 0; i < group.length; i += 1) {
          const item = group[i]
          const yNorm = shellCount === 1 ? 0 : 1 - ((globalIdx + 0.5) / shellCount) * 2
          const radial = Math.sqrt(Math.max(0, 1 - yNorm * yNorm))
          const theta =
            GOLDEN_ANGLE * globalIdx + sectorShift * layers.sector + shell * layers.twist
          const x = Math.cos(theta) * radial * baseR
          const y = yNorm * baseR * layers.flatness
          const z = Math.sin(theta) * radial * baseR
          const degree = degreeById.get(item.id) ?? 0
          indexById.set(item.id, nodes.length)
          nodes.push({
            id: item.id,
            kind: item.kind,
            label: item.label,
            address: item.address ?? item.id,
            x,
            y,
            z,
            radius: nodeRadiusFor(degree, item.weight, base, layers),
            shell,
            degree
          })
          globalIdx += 1
        }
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

  const result: IGraph3dLayout = { nodes, edges, indexById, neighbors: neighborLists }
  if (cache.size >= MAX_LAYOUT_CACHE) {
    const oldest = cache.keys().next().value
    if (oldest !== undefined) cache.delete(oldest)
  }
  cache.set(cacheKey, result)
  return result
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
