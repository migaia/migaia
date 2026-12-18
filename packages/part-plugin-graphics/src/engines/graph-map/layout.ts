/**
 * Deterministic O(V + E) radial layered layout and O(1) uniform spatial hash picking grid
 * (`parts/graph-map/layout.ts`).
 */
import type {
  IGraphMapData,
  IGraphMapLayout,
  IGraphMapLayoutEdge,
  IGraphMapLayoutNode,
  IGraphMapNode
} from './types.ts'

/** Compile-time fixed ring index lookup by unit kind (0 = center pivot, 1..3 = concentric rings). */
const RING_BY_KIND: Readonly<Record<string, number>> = {
  project: 0,
  page: 1,
  fragment: 1,
  part: 1,
  node: 1,
  layout: 1,
  store: 2,
  derive: 2,
  context: 2,
  model: 2,
  resource: 3,
  effect: 3,
  hook: 3,
  errors: 3,
  messages: 3,
  theme: 3,
  style: 3,
  build: 3,
  env: 3
}

/** Compile-time fixed number of concentric rings (0..3). */
const RING_COUNT = 4

/** Spatial hash cell size in CSS pixels for O(1) pointer hit testing. */
const GRID_CELL_SIZE = 24

/** Integer offset biasing signed grid coordinates into positive integer hash keys. */
const GRID_BIAS = 4096

/** Multiplier packing `(cx, cy)` cell coordinates into one unique integer key. */
const GRID_STRIDE = 8192

/** Returns the concentric ring index `[0..3]` for a graph node `kind`. */
function ringForKind(kind: string): number {
  return RING_BY_KIND[kind] ?? 3
}

/** Computes node visual radius in CSS pixels from optional `weight` and total node count. */
function nodeRadiusFor(weight: number | undefined, totalNodes: number): number {
  /** Base radius tightened slightly for dense graphs (>= 500 nodes) so picking stays crisp. */
  const base = totalNodes >= 500 ? 3.5 : 6
  if (weight === undefined || !Number.isFinite(weight) || weight <= 0) return base
  return Math.min(base + 5, base + Math.log2(1 + weight) * 1.2)
}

/**
 * Computes a deterministic O(V + E) radial layered layout centered inside `(width, height)`.
 * Preserves input order within each ring without sorting growable collections.
 */
export function computeRadialGraphLayout(
  graph: IGraphMapData | undefined,
  width: number,
  height: number
): IGraphMapLayout {
  /** Input node and edge lists (default empty). */
  const rawNodes = graph?.nodes ?? []
  const rawEdges = graph?.edges ?? []
  /** Fixed 4-ring buckets populated in a single O(V) pass. */
  const buckets: IGraphMapNode[][] = [[], [], [], []]
  for (const node of rawNodes) {
    buckets[ringForKind(node.kind)].push(node)
  }

  /** Canvas center coordinates (shifted slightly above bottom legend/card clearance). */
  const cx = width * 0.5
  const cy = height * 0.48
  /** Maximum usable radius leaving margin for outer nodes and floating legend/info card. */
  const maxRadius = Math.max(24, Math.min(width, height) * 0.39)
  /** Positioned nodes in deterministic ring order. */
  const nodes: IGraphMapLayoutNode[] = []
  /** O(1) lookup from node id to its index in `nodes`. */
  const indexById = new Map<string, number>()

  for (let ring = 0; ring < RING_COUNT; ring += 1) {
    const group = buckets[ring]
    const count = group.length
    if (count === 0) continue
    /** Concentric radius for this ring (ring 0 sits at the center pivot unless multiple items). */
    const ringRadius = ring === 0 ? (count === 1 ? 0 : maxRadius * 0.12) : (maxRadius * ring) / 3
    for (let i = 0; i < count; i += 1) {
      const item = group[i]
      /**
       * Angle offset slightly clockwise from 12-o'clock (-PI/2 + 0.28 rad) so ring labels placed on
       * the vertical ring axis never collide with laid-out nodes.
       */
      const angle = (Math.PI * 2 * i) / count - Math.PI * 0.5 + 0.28
      /** Sub-ring jitter for dense rings (> 48 nodes) to prevent overlap in O(1). */
      const subOffset = count > 48 ? ((i % 3) - 1) * Math.min(14, maxRadius * 0.08) : 0
      const r = Math.max(0, ringRadius + subOffset)
      const x = cx + Math.cos(angle) * r
      const y = cy + Math.sin(angle) * r
      indexById.set(item.id, nodes.length)
      nodes.push({
        id: item.id,
        kind: item.kind,
        label: item.label,
        x,
        y,
        radius: nodeRadiusFor(item.weight, rawNodes.length),
        ring
      })
    }
  }

  /** Resolved edges and undirected neighbor adjacency built in one O(E) pass. */
  const edges: IGraphMapLayoutEdge[] = []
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
    const fromList = neighborLists.get(edge.from)
    if (fromList === undefined) neighborLists.set(edge.from, [edge.to])
    else fromList.push(edge.to)
    const toList = neighborLists.get(edge.to)
    if (toList === undefined) neighborLists.set(edge.to, [edge.from])
    else toList.push(edge.from)
  }

  return { nodes, edges, indexById, neighbors: neighborLists }
}

/** Uniform spatial hash grid providing O(1) average-case pointer picking over laid-out nodes. */
export class SpatialPickGrid {
  /** Node indices bucketed by packed `(cellX, cellY)` integer hash key. */
  readonly #cells = new Map<number, number[]>()
  /** Positioned nodes referenced by index. */
  #nodes: readonly IGraphMapLayoutNode[] = []

  /** Rebuilds the spatial grid from `nodes` in O(V). */
  rebuild(nodes: readonly IGraphMapLayoutNode[]): void {
    this.#cells.clear()
    this.#nodes = nodes
    for (let i = 0; i < nodes.length; i += 1) {
      const n = nodes[i]
      const key = this.#cellKey(Math.floor(n.x / GRID_CELL_SIZE), Math.floor(n.y / GRID_CELL_SIZE))
      const bucket = this.#cells.get(key)
      if (bucket === undefined) this.#cells.set(key, [i])
      else bucket.push(i)
    }
  }

  /** Returns the closest node within `maxDist` of `(x, y)` by scanning the 3x3 cell neighborhood. */
  pick(x: number, y: number, maxDist = 14): IGraphMapLayoutNode | undefined {
    /** Cell coordinates containing the pointer. */
    const cx = Math.floor(x / GRID_CELL_SIZE)
    const cy = Math.floor(y / GRID_CELL_SIZE)
    /** Closest matching node and its squared distance. */
    let best: IGraphMapLayoutNode | undefined
    let bestDistSq = maxDist * maxDist

    for (let dx = -1; dx <= 1; dx += 1) {
      for (let dy = -1; dy <= 1; dy += 1) {
        const bucket = this.#cells.get(this.#cellKey(cx + dx, cy + dy))
        if (bucket === undefined) continue
        for (const idx of bucket) {
          const candidate = this.#nodes[idx]
          const rx = candidate.x - x
          const ry = candidate.y - y
          const distSq = rx * rx + ry * ry
          const hitRadius = Math.max(maxDist, candidate.radius + 4)
          if (distSq <= hitRadius * hitRadius && distSq <= bestDistSq) {
            bestDistSq = distSq
            best = candidate
          }
        }
      }
    }
    return best
  }

  /** Packs integer cell coordinates into a collision-free numeric Map key. */
  #cellKey(cx: number, cy: number): number {
    return (cx + GRID_BIAS) * GRID_STRIDE + (cy + GRID_BIAS)
  }
}
