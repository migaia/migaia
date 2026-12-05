/**
 * View model of the layout designer and the actions it emits. The designer is presentational: the
 * editor computes the regions from the layout tree it edits, and applies every action through the
 * shared edit path.
 */
import {
  LayoutGridEngine,
  type ILayoutCell,
  type ILayoutRemoveResult
} from '../canvas/layout-grid.ts'

/** Region kinds offered by the designer; the last two are not supported yet. */
export const LayoutRegionKind = {
  card: 'card',
  native: 'native',
  scale: 'scale',
  draggable: 'draggable',
  dragScale: 'dragScale'
} as const

export type LayoutRegionKind = keyof typeof LayoutRegionKind

/** One region on the board, as the editor projects it from the layout tree. */
export type ILayoutDesignerRegion = {
  readonly id: string
  /** Label in the active locale; empty when the region has none. */
  readonly label: string
  readonly kind: LayoutRegionKind | ''
  /** Cell at the active device width (breakpoint cells when they exist). */
  readonly cell: ILayoutCell
  /** True when the region holds the page content (the `content` slot). */
  readonly primary: boolean
  /** True when a page puts content into this region. */
  readonly hasContent: boolean
  readonly axis: 'x' | 'y'
  /** Minimum width in px as text; empty when unset. */
  readonly minWidth: string
  /** Minimum height in px as text; empty when unset. */
  readonly minHeight: string
}

/** One theme spacing step the gap snaps to. */
export type ILayoutGapStep = {
  readonly token: string
  readonly px: number
}

/** Actions the designer emits through its `action` event. */
export type ILayoutDesignerAction =
  | { readonly type: 'names'; readonly zh: string; readonly en: string }
  | { readonly type: 'grid'; readonly columns?: number; readonly gap?: string }
  | { readonly type: 'cells'; readonly cells: Readonly<Record<string, ILayoutCell>> }
  | {
      readonly type: 'add'
      readonly regions: readonly { readonly id: string; readonly cell: ILayoutCell }[]
    }
  | {
      readonly type: 'remove'
      readonly ids: readonly string[]
      readonly cells: Readonly<Record<string, ILayoutCell>>
      /** Region that receives the slots of the removed regions. */
      readonly moveContentTo?: string
    }
  | { readonly type: 'select'; readonly id: string }
  | { readonly type: 'kind'; readonly id: string; readonly kind: LayoutRegionKind }
  | { readonly type: 'primary'; readonly id: string }
  | { readonly type: 'rename'; readonly id: string; readonly next: string }
  | {
      readonly type: 'scale'
      readonly id: string
      readonly axis?: 'x' | 'y'
      /** Minimum width in px; `null` removes it. */
      readonly minWidth?: number | null
      readonly minHeight?: number | null
    }
  | { readonly type: 'save'; readonly zh: string; readonly en: string }
  | { readonly type: 'apply'; readonly pageId: string }
  | { readonly type: 'close' }

/** A region as the grid engine sees it: its id and cell. */
export type ICellRegion = { readonly id: string; readonly cell: ILayoutCell }

/** Builds the grid engine over the regions, in creation order. */
export function engineOf(columns: number, regions: readonly ICellRegion[]) {
  return new LayoutGridEngine({
    columns,
    cells: regions.map((region) => [region.id, region.cell] as const)
  })
}

/**
 * Cells that differ between the regions as shown and the engine after an operation, so the action
 * carries every cell the operation (or the engine's own clean-up) changed.
 */
export function changedCells(
  regions: readonly ICellRegion[],
  engine: LayoutGridEngine
): Record<string, ILayoutCell> {
  /** Cells after the operation. */
  const after = engine.cells()
  /** Changed cells by region id. */
  const changed: Record<string, ILayoutCell> = {}
  for (const region of regions) {
    /** Cell after the operation. */
    const next = after.get(region.id)
    if (next !== undefined && !sameCell(region.cell, next)) changed[region.id] = next
  }
  return changed
}

/** True when two cells are the same placement. */
function sameCell(left: ILayoutCell, right: ILayoutCell): boolean {
  return (
    left.colStart === right.colStart &&
    left.colSpan === right.colSpan &&
    left.rowStart === right.rowStart &&
    left.rowSpan === right.rowSpan
  )
}

/**
 * Region id not used yet: `region-<n>` with the smallest free `n`, counted from the number of
 * regions plus one so ids follow creation order.
 */
export function nextRegionId(taken: ReadonlySet<string>, start: number): string {
  /** Candidate number. */
  let n = start
  while (taken.has(`region-${n}`)) n += 1
  return `region-${n}`
}

/**
 * Plans a region count change: added regions at the first free cells, or the last-created regions
 * removed. A region holding page content is not removed; `confirm` names it so the designer asks.
 */
export function planRegionCount(
  columns: number,
  regions: readonly ILayoutDesignerRegion[],
  count: number,
  /** Removes regions holding page content too, moving their content to the first region. */
  force = false
):
  | { readonly kind: 'none' }
  | { readonly kind: 'add'; readonly action: ILayoutDesignerAction }
  | { readonly kind: 'remove'; readonly action: ILayoutDesignerAction }
  | { readonly kind: 'confirm'; readonly id: string } {
  /** Target count, clamped to at least one region. */
  const target = Math.max(1, Math.round(count))
  if (!Number.isFinite(target) || target === regions.length) return { kind: 'none' }
  /** Engine over the current regions. */
  const engine = engineOf(columns, regions)
  if (target > regions.length) {
    /** Ids in use, including the ones added in this plan. */
    const taken = new Set(regions.map((region) => region.id))
    /** Added regions with their cells. */
    const added: { id: string; cell: ILayoutCell }[] = []
    for (let i = regions.length; i < target; i += 1) {
      /** New region id. */
      const id = nextRegionId(taken, i + 1)
      taken.add(id)
      /** Cell the engine placed the region at. */
      const placed = engine.add(id).get(id) as ILayoutCell
      added.push({ id, cell: placed })
    }
    return { kind: 'add', action: { type: 'add', regions: added } }
  }
  /** Removed region ids, last-created first. */
  const ids: string[] = []
  for (let i = regions.length - 1; i >= target; i -= 1) {
    /** Region removed by this step. */
    const region = regions[i] as ILayoutDesignerRegion
    /** Removal outcome. */
    const result: ILayoutRemoveResult = engine.remove(region.id, {
      hasContent: region.hasContent && !force
    })
    if (result.needsConfirmation) return { kind: 'confirm', id: region.id }
    ids.push(region.id)
  }
  /** Remaining regions. */
  const kept = regions.slice(0, target)
  return {
    kind: 'remove',
    action: {
      type: 'remove',
      ids,
      cells: changedCells(kept, engine),
      ...(force ? { moveContentTo: kept[0]?.id } : {})
    }
  }
}

/** Snaps a gap in px to the nearest theme spacing step. */
export function snapGap(px: number, steps: readonly ILayoutGapStep[]): ILayoutGapStep | undefined {
  /** Closest step found so far. */
  let best: ILayoutGapStep | undefined
  for (const step of steps) {
    if (best === undefined || Math.abs(step.px - px) < Math.abs(best.px - px)) best = step
  }
  return best
}
