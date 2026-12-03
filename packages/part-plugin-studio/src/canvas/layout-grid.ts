/**
 * Layout designer grid engine (`canvas/layout-grid.ts`): places custom layout regions on a CSS grid
 * the way the generated layout renders them. Regions snap to whole cells, colliding regions are
 * pushed down (in a cascade), and every region then moves up into free rows, so regions never
 * overlap. The engine is pure (no DOM) and keeps a row occupancy table, so one operation costs work
 * linear in the regions and grid cells it touches; it never sorts the regions.
 */

/** One region placement in 1-based CSS grid lines. */
export type ILayoutCell = {
  readonly colStart: number
  readonly colSpan: number
  readonly rowStart: number
  readonly rowSpan: number
}

/** Size of a region in whole cells. */
export type ILayoutCellSize = {
  readonly colSpan: number
  readonly rowSpan: number
}

/** Construction options: grid column count and the initial cells keyed by region id. */
export type ILayoutGridEngineOptions = {
  readonly columns: number
  /** Initial cells in creation order; a region that overlaps earlier ones pushes them down. */
  readonly cells: Iterable<readonly [string, ILayoutCell]>
}

/**
 * Outcome of `remove`. A region that holds page content is kept and `needsConfirmation` is set, so
 * the designer can ask before deleting it; `changed` lists regions moved up by the removal.
 */
export type ILayoutRemoveResult = {
  readonly removed: boolean
  readonly needsConfirmation: boolean
  readonly changed: ReadonlyMap<string, ILayoutCell>
}

/** Board geometry used to map pixels to cells; `gap` and `rowHeight` are in pixels. */
export type ILayoutBoardGeometry = {
  readonly width: number
  readonly columns: number
  readonly gap: number
  readonly rowHeight: number
}

/** Edit request that applies a set of changed cells as one undoable `batch-nodes` command. */
export type ILayoutCellEditRequest = {
  readonly command: 'batch-nodes'
  readonly payload: {
    readonly page: string
    readonly action: 'set-layer'
    readonly layer: 'layout'
    readonly values: Readonly<Record<string, ILayoutCell>>
  }
}

/** Size given to a region added without an explicit size (clamped to the column count). */
const DEFAULT_REGION_SIZE: ILayoutCellSize = { colSpan: 4, rowSpan: 2 }

/** Clamps `value` to a whole number in `[min, max]`. */
function clampWhole(value: number, min: number, max: number): number {
  /** Value rounded to a whole cell. */
  const whole = Math.round(value)
  return Math.min(Math.max(whole, min), max)
}

/** Returns true when two cells hold exactly the same placement. */
function sameCell(left: ILayoutCell | undefined, right: ILayoutCell): boolean {
  return (
    left !== undefined &&
    left.colStart === right.colStart &&
    left.colSpan === right.colSpan &&
    left.rowStart === right.rowStart &&
    left.rowSpan === right.rowSpan
  )
}

/**
 * Pure grid placement engine for one layout board. Owns the cells of every region (in creation
 * order) and a row occupancy table that maps each grid cell to the region covering it.
 */
export class LayoutGridEngine {
  /** Grid column count; every cell stays inside columns `1..#columns`. */
  readonly #columns: number

  /** Current cell of every region, in creation order. */
  readonly #cells = new Map<string, ILayoutCell>()

  /** Row occupancy table: `#rows[row - 1][col - 1]` is the region id covering that grid cell. */
  readonly #rows: (string | undefined)[][] = []

  /** Builds the engine; initial cells are clamped, de-overlapped and compacted upward. */
  constructor(options: ILayoutGridEngineOptions) {
    this.#columns = Math.max(1, Math.round(options.columns))
    for (const [id, cell] of options.cells) {
      this.#cells.set(id, this.#clamp(cell))
      this.#pushFrom(id)
    }
    this.#compact()
  }

  /** Current cell of every region, in creation order. */
  cells(): ReadonlyMap<string, ILayoutCell> {
    return new Map(this.#cells)
  }

  /**
   * Moves region `id` so its top-left cell is (`colStart`, `rowStart`), clamped to the grid.
   * Returns the cells that changed, the moved region included; unknown ids change nothing.
   */
  move(id: string, colStart: number, rowStart: number): ReadonlyMap<string, ILayoutCell> {
    /** Current cell of the moved region. */
    const current = this.#cells.get(id)
    if (current === undefined) return new Map()
    return this.#apply(id, { ...current, colStart, rowStart })
  }

  /**
   * Resizes region `id` to `colSpan` × `rowSpan` cells, clamped to the grid (the start column moves
   * left when the new span would cross the last column). Returns the cells that changed.
   */
  resize(id: string, colSpan: number, rowSpan: number): ReadonlyMap<string, ILayoutCell> {
    /** Current cell of the resized region. */
    const current = this.#cells.get(id)
    if (current === undefined) return new Map()
    return this.#apply(id, { ...current, colSpan, rowSpan })
  }

  /**
   * Adds region `id` at the first free cell in reading order (row, then column) with `size`, or the
   * default size. Re-adding an existing id re-places it. Returns the cells that changed.
   */
  add(id: string, size: ILayoutCellSize = DEFAULT_REGION_SIZE): ReadonlyMap<string, ILayoutCell> {
    /** Snapshot taken before the change, for the changed-cell result. */
    const before = new Map(this.#cells)
    /** Previous cell when the id already exists. */
    const existing = this.#cells.get(id)
    if (existing !== undefined) this.#vacate(id, existing)
    /** Requested size clamped to the grid. */
    const sized = this.#clamp({ colStart: 1, rowStart: 1, ...size })
    this.#cells.set(id, this.#firstFreeCell(sized.colSpan, sized.rowSpan))
    this.#occupy(id, this.#cells.get(id)!)
    this.#compact()
    return this.#changedSince(before, id)
  }

  /**
   * Removes region `id`. A region that holds page content (`hasContent`) is kept and the result
   * asks for confirmation; otherwise the region is removed and the others move up into the freed
   * rows.
   */
  remove(id: string, options: { readonly hasContent?: boolean } = {}): ILayoutRemoveResult {
    /** Cell of the region to remove. */
    const current = this.#cells.get(id)
    if (current === undefined)
      return { removed: false, needsConfirmation: false, changed: new Map() }
    if (options.hasContent === true) {
      return { removed: false, needsConfirmation: true, changed: new Map() }
    }
    /** Snapshot taken before the removal, for the changed-cell result. */
    const before = new Map(this.#cells)
    this.#vacate(id, current)
    this.#cells.delete(id)
    this.#compact()
    return { removed: true, needsConfirmation: false, changed: this.#changedSince(before) }
  }

  /** Region ids in reading order (by row, then column): the default narrow-screen order. */
  readingOrder(): readonly string[] {
    /** Ids in the order their top-left cells are met. */
    const order: string[] = []
    for (let row = 0; row < this.#rows.length; row += 1) {
      /** Occupancy of this row. */
      const line = this.#rows[row]!
      for (let col = 0; col < this.#columns; col += 1) {
        /** Region covering this grid cell. */
        const id = line[col]
        if (id === undefined) continue
        /** Cell of that region. */
        const cell = this.#cells.get(id)!
        if (cell.rowStart === row + 1 && cell.colStart === col + 1) order.push(id)
      }
    }
    return order
  }

  /** Places `next` for region `id`, pushes colliding regions down, compacts, and reports changes. */
  #apply(id: string, next: ILayoutCell): ReadonlyMap<string, ILayoutCell> {
    /** Snapshot taken before the change, for the changed-cell result. */
    const before = new Map(this.#cells)
    this.#vacate(id, this.#cells.get(id)!)
    this.#cells.set(id, this.#clamp(next))
    this.#pushFrom(id)
    this.#compact()
    return this.#changedSince(before, id)
  }

  /** Clamps a cell to the grid: spans at least 1, start column so the region ends inside the grid. */
  #clamp(cell: ILayoutCell): ILayoutCell {
    /** Column span within the grid width. */
    const colSpan = clampWhole(cell.colSpan, 1, this.#columns)
    /** Row span of at least one row. */
    const rowSpan = clampWhole(cell.rowSpan, 1, Number.MAX_SAFE_INTEGER)
    return {
      colStart: clampWhole(cell.colStart, 1, this.#columns - colSpan + 1),
      colSpan,
      rowStart: clampWhole(cell.rowStart, 1, Number.MAX_SAFE_INTEGER),
      rowSpan
    }
  }

  /**
   * Occupies the cell of `startId` and pushes every region it covers to just below it, in a
   * cascade. Regions only ever move down here, so the queue ends.
   */
  #pushFrom(startId: string): void {
    /** Regions still to place, read through `head`. */
    const queue: string[] = [startId]
    for (let head = 0; head < queue.length; head += 1) {
      /** Region being placed. */
      const id = queue[head]!
      /** Its cell. */
      const cell = this.#cells.get(id)!
      for (const other of this.#occupants(cell, id)) {
        /** Cell of the region in the way. */
        const blocked = this.#cells.get(other)!
        this.#vacate(other, blocked)
        this.#cells.set(other, { ...blocked, rowStart: cell.rowStart + cell.rowSpan })
        queue.push(other)
      }
      this.#occupy(id, cell)
    }
  }

  /**
   * Moves every region up into free rows, visiting regions in reading order through the occupancy
   * table. Regions move straight up only, never sideways and never above row 1.
   */
  #compact(): void {
    /** Regions already visited in this pass. */
    const visited = new Set<string>()
    for (let row = 0; row < this.#rows.length; row += 1) {
      for (let col = 0; col < this.#columns; col += 1) {
        /** Region covering this grid cell. */
        const id = this.#rows[row]?.[col]
        if (id === undefined || visited.has(id)) continue
        visited.add(id)
        /** Region cell before compaction. */
        const cell = this.#cells.get(id)!
        this.#vacate(id, cell)
        /** Highest free start row found so far. */
        let rowStart = cell.rowStart
        while (rowStart > 1 && this.#rowFree(rowStart - 1, cell.colStart, cell.colSpan)) {
          rowStart -= 1
        }
        /** Compacted cell. */
        const moved = rowStart === cell.rowStart ? cell : { ...cell, rowStart }
        this.#cells.set(id, moved)
        this.#occupy(id, moved)
      }
    }
    this.#trimRows()
  }

  /** Returns the top-left of the first free `colSpan` × `rowSpan` area in reading order. */
  #firstFreeCell(colSpan: number, rowSpan: number): ILayoutCell {
    for (let row = 1; row <= this.#rows.length; row += 1) {
      for (let col = 1; col + colSpan - 1 <= this.#columns; col += 1) {
        /** Candidate placement. */
        const candidate = { colStart: col, colSpan, rowStart: row, rowSpan }
        if (this.#occupants(candidate, undefined).size === 0) return candidate
      }
    }
    return { colStart: 1, colSpan, rowStart: this.#rows.length + 1, rowSpan }
  }

  /** Region ids, other than `selfId`, covering any grid cell of `cell`. */
  #occupants(cell: ILayoutCell, selfId: string | undefined): Set<string> {
    /** Ids found, in table order. */
    const found = new Set<string>()
    /** Last row of `cell` that exists in the table. */
    const lastRow = Math.min(cell.rowStart + cell.rowSpan - 1, this.#rows.length)
    for (let row = cell.rowStart; row <= lastRow; row += 1) {
      /** Occupancy of this row. */
      const line = this.#rows[row - 1]!
      for (let col = cell.colStart; col < cell.colStart + cell.colSpan; col += 1) {
        /** Region covering this grid cell. */
        const id = line[col - 1]
        if (id !== undefined && id !== selfId) found.add(id)
      }
    }
    return found
  }

  /** True when grid row `row` is free across `colSpan` columns from `colStart`. */
  #rowFree(row: number, colStart: number, colSpan: number): boolean {
    /** Occupancy of this row. */
    const line = this.#rows[row - 1]
    if (line === undefined) return true
    for (let col = colStart; col < colStart + colSpan; col += 1) {
      if (line[col - 1] !== undefined) return false
    }
    return true
  }

  /** Writes `id` into every grid cell of `cell`, growing the table as needed. */
  #occupy(id: string, cell: ILayoutCell): void {
    while (this.#rows.length < cell.rowStart + cell.rowSpan - 1) {
      this.#rows.push(Array.from({ length: this.#columns }, () => undefined))
    }
    for (let row = cell.rowStart; row < cell.rowStart + cell.rowSpan; row += 1) {
      /** Occupancy of this row. */
      const line = this.#rows[row - 1]!
      for (let col = cell.colStart; col < cell.colStart + cell.colSpan; col += 1) line[col - 1] = id
    }
  }

  /** Clears every grid cell of `cell` that `id` still holds. */
  #vacate(id: string, cell: ILayoutCell): void {
    /** Last row of `cell` that exists in the table. */
    const lastRow = Math.min(cell.rowStart + cell.rowSpan - 1, this.#rows.length)
    for (let row = cell.rowStart; row <= lastRow; row += 1) {
      /** Occupancy of this row. */
      const line = this.#rows[row - 1]!
      for (let col = cell.colStart; col < cell.colStart + cell.colSpan; col += 1) {
        if (line[col - 1] === id) line[col - 1] = undefined
      }
    }
  }

  /** Drops empty rows at the bottom of the table. */
  #trimRows(): void {
    while (
      this.#rows.length > 0 &&
      this.#rows[this.#rows.length - 1]!.every((id) => id === undefined)
    ) {
      this.#rows.pop()
    }
  }

  /** Cells that differ from `before` (plus `forcedId`, when given), in creation order. */
  #changedSince(
    before: ReadonlyMap<string, ILayoutCell>,
    forcedId?: string
  ): ReadonlyMap<string, ILayoutCell> {
    /** Changed cells. */
    const changed = new Map<string, ILayoutCell>()
    for (const [id, cell] of this.#cells) {
      if (id === forcedId || !sameCell(before.get(id), cell)) changed.set(id, cell)
    }
    return changed
  }
}

/**
 * Maps a board pixel to the cell under it, rounding at half a cell, clamped to the grid. Columns
 * share `width` minus the gaps; rows are `rowHeight` tall with `gap` between them.
 */
export function snapToCell(
  point: { readonly x: number; readonly y: number },
  board: ILayoutBoardGeometry
): { readonly colStart: number; readonly rowStart: number } {
  /** Column count of at least one. */
  const columns = Math.max(1, Math.round(board.columns))
  /** Width of one column track. */
  const columnWidth = (board.width - board.gap * (columns - 1)) / columns
  /** Distance between two column starts. */
  const columnPitch = columnWidth + board.gap
  /** Distance between two row starts. */
  const rowPitch = board.rowHeight + board.gap
  return {
    colStart: clampWhole(point.x / columnPitch + 1, 1, columns),
    rowStart: clampWhole(point.y / rowPitch + 1, 1, Number.MAX_SAFE_INTEGER)
  }
}

/** Builds the one undoable `batch-nodes` edit that writes `changed` cells into layout `layoutId`. */
export function layoutCellEditRequest(
  layoutId: string,
  changed: ReadonlyMap<string, ILayoutCell>
): ILayoutCellEditRequest {
  return {
    command: 'batch-nodes',
    payload: {
      page: `layout:${layoutId}`,
      action: 'set-layer',
      layer: 'layout',
      values: Object.fromEntries(changed)
    }
  }
}
