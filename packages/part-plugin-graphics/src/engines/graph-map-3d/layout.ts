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

/** Base concentric 3D shell radii in world units. */
export const SHELL_RADII: readonly number[] = [0, 40, 74, 108]

/** Golden angle in radians for uniform O(n) Fibonacci sphere distribution. */
const GOLDEN_ANGLE = Math.PI * (3 - Math.sqrt(5))

/** Maximum cached layouts retained by content hash. */
const MAX_LAYOUT_CACHE = 16

/** Content-hash layout cache avoiding recomputation on identical graphs. */
const LAYOUT_CACHE = new Map<string, IGraph3dLayout>()

/** Maps a metadata node kind to its concentric shell `[0..3]`. */
function shellForKind(kind: string): number {
  return SHELL_BY_KIND[kind] ?? 3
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

/** Computes world-space sphere radius for a node based on degree, weight, and graph size. */
function nodeRadiusFor(degree: number, weight: number | undefined, total: number): number {
  const base = total >= 500 ? 1.4 : total >= 120 ? 2.0 : 2.7
  const signal = Math.max(degree, weight !== undefined && Number.isFinite(weight) ? weight : 0)
  if (signal <= 0) return base
  return Math.min(base + 2.4, base + Math.log2(1 + signal) * 0.55)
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
export function compute3dShellLayout(graph: IGraph3dData | undefined): IGraph3dLayout {
  const cacheKey = hashGraph3d(graph)
  const cached = LAYOUT_CACHE.get(cacheKey)
  if (cached !== undefined) return cached

  const rawNodes = graph?.nodes ?? []
  const rawEdges = graph?.edges ?? []

  /** Precompute undirected node degrees in one O(E) pass for degree-based sizing. */
  const degreeById = new Map<string, number>()
  for (const edge of rawEdges) {
    degreeById.set(edge.from, (degreeById.get(edge.from) ?? 0) + 1)
    degreeById.set(edge.to, (degreeById.get(edge.to) ?? 0) + 1)
  }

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
        radius: nodeRadiusFor(degree, item.weight, rawNodes.length),
        shell: shellForKind(item.kind),
        degree
      })
    }
  } else {
    /** Fixed 4-shell buckets grouped by kind for clustered distribution in O(V). */
    const shellKinds: Map<string, IGraph3dNode[]>[] = [new Map(), new Map(), new Map(), new Map()]
    for (const item of rawNodes) {
      const shell = shellForKind(item.kind)
      const byKind = shellKinds[shell]
      const list = byKind.get(item.kind)
      if (list === undefined) byKind.set(item.kind, [item])
      else list.push(item)
    }
    for (let shell = 0; shell < SHELL_COUNT; shell += 1) {
      const byKind = shellKinds[shell]
      let shellCount = 0
      for (const list of byKind.values()) shellCount += list.length
      if (shellCount === 0) continue
      /** Ensure minimum surface area per node so spheres never collapse into one overlapping ball. */
      const minRadiusForSeparation = Math.sqrt(shellCount * 22)
      const baseR =
        shell === 0
          ? shellCount === 1
            ? 0
            : Math.max(14, minRadiusForSeparation * 0.5)
          : Math.max(SHELL_RADII[shell], minRadiusForSeparation)
      let globalIdx = 0
      for (const [kind, group] of byKind) {
        const sectorShift = kindSectorOffset(kind)
        for (let i = 0; i < group.length; i += 1) {
          const item = group[i]
          const yNorm = shellCount === 1 ? 0 : 1 - ((globalIdx + 0.5) / shellCount) * 2
          const radial = Math.sqrt(Math.max(0, 1 - yNorm * yNorm))
          const theta = GOLDEN_ANGLE * globalIdx + sectorShift * 0.25 + shell * 0.7
          const x = Math.cos(theta) * radial * baseR
          const y = yNorm * baseR * 0.72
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
            radius: nodeRadiusFor(degree, item.weight, rawNodes.length),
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
  if (LAYOUT_CACHE.size >= MAX_LAYOUT_CACHE) {
    const oldest = LAYOUT_CACHE.keys().next().value
    if (oldest !== undefined) LAYOUT_CACHE.delete(oldest)
  }
  LAYOUT_CACHE.set(cacheKey, result)
  return result
}

/**
 * Computes the 3D shell layout asynchronously via a Web Worker for large graphs (`>= 400` nodes)
 * when Worker + Blob URLs are available, with a synchronous fallback for Node/test environments.
 */
export async function compute3dShellLayoutAsync(
  graph: IGraph3dData | undefined
): Promise<IGraph3dLayout> {
  const cacheKey = hashGraph3d(graph)
  const cached = LAYOUT_CACHE.get(cacheKey)
  if (cached !== undefined) return cached
  const nodeCount = graph?.nodes.length ?? 0
  if (
    nodeCount < 400 ||
    typeof Worker === 'undefined' ||
    typeof Blob === 'undefined' ||
    typeof URL === 'undefined' ||
    typeof URL.createObjectURL !== 'function'
  ) {
    return compute3dShellLayout(graph)
  }
  /** Lightweight inline worker computing only the coordinate arrays off the main thread. */
  const workerSource = `
    self.onmessage = function(ev) {
      var nodes = ev.data.nodes || [];
      var count = nodes.length;
      var golden = Math.PI * (3 - Math.sqrt(5));
      var out = new Float32Array(count * 3);
      var r = Math.max(108, Math.sqrt(count * 22));
      for (var i = 0; i < count; i++) {
        var yNorm = count === 1 ? 0 : 1 - ((i + 0.5) / count) * 2;
        var radial = Math.sqrt(Math.max(0, 1 - yNorm * yNorm));
        var theta = golden * i;
        out[i * 3] = Math.cos(theta) * radial * r;
        out[i * 3 + 1] = yNorm * r * 0.72;
        out[i * 3 + 2] = Math.sin(theta) * radial * r;
      }
      self.postMessage({ coords: out }, [out.buffer]);
    };
  `
  try {
    const blobUrl = URL.createObjectURL(new Blob([workerSource], { type: 'text/javascript' }))
    const coords = await new Promise<Float32Array>((resolve, reject) => {
      const worker = new Worker(blobUrl)
      worker.onmessage = (ev: MessageEvent<{ readonly coords: Float32Array }>) => {
        worker.terminate()
        URL.revokeObjectURL(blobUrl)
        resolve(ev.data.coords)
      }
      worker.onerror = (err) => {
        worker.terminate()
        URL.revokeObjectURL(blobUrl)
        reject(err)
      }
      worker.postMessage({ nodes: graph?.nodes ?? [] })
    })
    const enriched: IGraph3dData = {
      nodes: (graph?.nodes ?? []).map((n, idx) => ({
        ...n,
        x: n.x ?? coords[idx * 3],
        y: n.y ?? coords[idx * 3 + 1],
        z: n.z ?? coords[idx * 3 + 2]
      })),
      edges: graph?.edges ?? []
    }
    const layout = compute3dShellLayout(enriched)
    LAYOUT_CACHE.set(cacheKey, layout)
    return layout
  } catch {
    return compute3dShellLayout(graph)
  }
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
