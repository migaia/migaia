/** Shared types and 天枢 light/dark palettes for `graphics:graph-map` (`parts/graph-map/types.ts`). */
import type { IRootProps } from '@migaia/part-host'

/** One node in the data-bound relationship graph passed to `graphics:graph-map`. */
export type IGraphMapNode = {
  readonly id: string
  readonly kind: string
  readonly label: string
  readonly weight?: number
}

/** One directed edge in the relationship graph passed to `graphics:graph-map`. */
export type IGraphMapEdge = {
  readonly from: string
  readonly to: string
  readonly kind: string
}

/** Graph payload bound to `graphics:graph-map`'s `graph` prop. */
export type IGraphMapData = {
  readonly nodes: readonly IGraphMapNode[]
  readonly edges: readonly IGraphMapEdge[]
}

/** Positioned node computed deterministically by `computeRadialGraphLayout`. */
export type IGraphMapLayoutNode = {
  readonly id: string
  readonly kind: string
  readonly label: string
  readonly x: number
  readonly y: number
  readonly radius: number
  readonly ring: number
}

/** Resolved edge with integer endpoint indices for O(1) array indexing during rendering. */
export type IGraphMapLayoutEdge = {
  readonly fromIndex: number
  readonly toIndex: number
  readonly fromId: string
  readonly toId: string
  readonly kind: string
}

/** Deterministic O(V + E) radial layout result with adjacency for keyboard navigation. */
export type IGraphMapLayout = {
  readonly nodes: readonly IGraphMapLayoutNode[]
  readonly edges: readonly IGraphMapLayoutEdge[]
  readonly indexById: ReadonlyMap<string, number>
  readonly neighbors: ReadonlyMap<string, readonly string[]>
}

/** Normalized RGBA tuple `[r, g, b, a]` in `[0, 1]` used by WebGL2 instanced shaders. */
export type IRgbaTuple = readonly [number, number, number, number]

/** Theme palette for `graphics:graph-map` matching 天枢 dark and light tokens. */
export type IGraphMapPalette = {
  readonly backgroundCss: string
  readonly backgroundRgba: IRgbaTuple
  readonly nodeDefault: IRgbaTuple
  readonly nodeDimmed: IRgbaTuple
  readonly nodeAccent: IRgbaTuple
  readonly nodeTrail: IRgbaTuple
  readonly nodePulse: IRgbaTuple
  readonly edgeDefault: IRgbaTuple
  readonly edgeDimmed: IRgbaTuple
  readonly edgeAccent: IRgbaTuple
  readonly edgeTrail: IRgbaTuple
  readonly ringCss: string
}

/** Event payload emitted on `hover`, `select`, `focus`, and `open` interactions. */
export type IGraphMapEventDetail = {
  readonly id: string | null
  readonly kind?: string
  readonly label?: string
}

/** Props accepted by `GraphicsGraphMap` (`graphics:graph-map`). */
export type IGraphicsGraphMapProps = {
  readonly graph?: IGraphMapData
  readonly focus?: readonly string[]
  readonly highlight?: readonly string[]
  readonly trail?: readonly string[]
  readonly pulse?: readonly string[]
  readonly selection?: string
  readonly layout?: 'radial'
  readonly theme?: 'dark' | 'light'
  readonly width?: number
  readonly height?: number
  readonly testId?: string
  /** Accessible name of the map. */
  readonly ariaLabel?: string
  /** Accessible name of the hidden node list. */
  readonly listLabel?: string
  readonly onHover?: (detail: IGraphMapEventDetail) => void
  readonly onSelect?: (detail: IGraphMapEventDetail) => void
  readonly onFocus?: (detail: IGraphMapEventDetail) => void
  readonly onOpen?: (detail: IGraphMapEventDetail) => void
} & IRootProps

/** Canonical 天枢 dark palette (deep blue-black ink + starlight warm gold accent). */
export const DARK_GRAPH_PALETTE: IGraphMapPalette = {
  backgroundCss: 'oklch(0.17 0.02 260)',
  backgroundRgba: [0.067, 0.082, 0.125, 1],
  nodeDefault: [0.58, 0.65, 0.78, 0.92],
  nodeDimmed: [0.34, 0.39, 0.49, 0.28],
  nodeAccent: [0.875, 0.745, 0.467, 1],
  nodeTrail: [0.64, 0.72, 0.96, 0.96],
  nodePulse: [0.95, 0.84, 0.56, 1],
  edgeDefault: [0.42, 0.49, 0.62, 0.35],
  edgeDimmed: [0.28, 0.32, 0.42, 0.12],
  edgeAccent: [0.875, 0.745, 0.467, 0.88],
  edgeTrail: [0.64, 0.72, 0.96, 0.78],
  ringCss: 'rgba(148, 163, 184, 0.14)'
}

/** Canonical 天枢 light palette (cool paper white + AA-deepened starlight accent). */
export const LIGHT_GRAPH_PALETTE: IGraphMapPalette = {
  backgroundCss: 'oklch(0.985 0.004 250)',
  backgroundRgba: [0.976, 0.98, 0.992, 1],
  nodeDefault: [0.33, 0.39, 0.51, 0.92],
  nodeDimmed: [0.68, 0.72, 0.79, 0.32],
  nodeAccent: [0.58, 0.43, 0.12, 1],
  nodeTrail: [0.32, 0.4, 0.66, 0.95],
  nodePulse: [0.68, 0.5, 0.14, 1],
  edgeDefault: [0.55, 0.6, 0.69, 0.35],
  edgeDimmed: [0.75, 0.78, 0.84, 0.15],
  edgeAccent: [0.58, 0.43, 0.12, 0.85],
  edgeTrail: [0.32, 0.4, 0.66, 0.75],
  ringCss: 'rgba(15, 23, 42, 0.1)'
}
