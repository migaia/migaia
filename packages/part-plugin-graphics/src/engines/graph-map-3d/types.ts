/** Types for the Three.js-backed 3D metadata relationship graph (`graphics:graph-map-3d`). */
import type { ReactNode } from 'react'
import type { IRootProps } from '@migaia/part-host'
import type { IGraph3dRules } from './rules.ts'

/** One metadata node in the 3D relationship graph. */
export type IGraph3dNode = {
  readonly id: string
  readonly kind: string
  readonly label: string
  readonly address?: string
  readonly x?: number
  readonly y?: number
  readonly z?: number
  readonly weight?: number
}

/** One directed semantic edge in the 3D relationship graph. */
export type IGraph3dEdge = {
  readonly from: string
  readonly to: string
  readonly kind: string
}

/** Complete 3D graph input payload. */
export type IGraph3dData = {
  readonly nodes: readonly IGraph3dNode[]
  readonly edges: readonly IGraph3dEdge[]
}

/** Positioned 3D node produced by `compute3dShellLayout`. */
export type IGraph3dLayoutNode = {
  readonly id: string
  readonly kind: string
  readonly label: string
  readonly address: string
  readonly x: number
  readonly y: number
  readonly z: number
  readonly radius: number
  readonly shell: number
  readonly degree: number
}

/** Resolved 3D edge referencing indices inside `IGraph3dLayout.nodes`. */
export type IGraph3dLayoutEdge = {
  readonly fromIndex: number
  readonly toIndex: number
  readonly fromId: string
  readonly toId: string
  readonly kind: string
}

/** Deterministic O(V + E) 3D layout output. */
export type IGraph3dLayout = {
  readonly nodes: readonly IGraph3dLayoutNode[]
  readonly edges: readonly IGraph3dLayoutEdge[]
  readonly indexById: ReadonlyMap<string, number>
  readonly neighbors: ReadonlyMap<string, readonly string[]>
}

/** Event detail emitted by `onHover`, `onSelect`, and `onOpen`. */
export type IGraph3dEventDetail = {
  readonly id: string | null
  readonly kind?: string
  readonly label?: string
  readonly address?: string
}

/** Props accepted by `GraphicsGraphMap3d`. */
export type IGraphicsGraphMap3dProps = {
  readonly graph?: IGraph3dData
  readonly selection?: string
  readonly localGraphDepth?: number
  readonly searchQuery?: string
  readonly kindFilters?: readonly string[]
  readonly agentTrail?: readonly string[]
  readonly humanFocus?: readonly string[]
  readonly width?: number
  readonly height?: number
  readonly testId?: string
  readonly ariaLabel?: string
  /** Overlay children, such as a `graphics:graph-control` toolbar. */
  readonly children?: ReactNode
  readonly onHover?: (detail: IGraph3dEventDetail) => void
  readonly onSelect?: (detail: IGraph3dEventDetail) => void
  readonly onOpen?: (detail: IGraph3dEventDetail) => void
} & Partial<IGraph3dRules> &
  IRootProps
