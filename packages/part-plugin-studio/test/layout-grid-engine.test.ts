/**
 * Layout designer grid engine (Addendum 39 §2b and §6, reviewer-owned; do not edit). Contract of
 * `src/canvas/layout-grid.ts`:
 *
 * - `new LayoutGridEngine({ columns, cells })`: cells are `{ colStart, colSpan, rowStart, rowSpan }`
 *   in 1-based grid lines, keyed by region node id, in creation order.
 * - `move(id, colStart, rowStart)`, `resize(id, colSpan, rowSpan)` and `add(id, size?)` return the
 *   cells that changed (the target included); colliding regions are pushed down, then every region
 *   moves up into free rows. Results are clamped to the grid.
 * - `remove(id, { hasContent })` removes an empty region; a region with content is kept and the
 *   result says confirmation is needed.
 * - `cells()` and `readingOrder()` (row, then column) read the state.
 * - `snapToCell(point, board)` maps a board pixel to the cell under it, rounding at half a cell.
 * - `layoutCellEditRequest(layoutId, changed)` is the one undoable edit request for a change.
 */
import { describe, expect, it } from 'vitest'
import * as grid from '../src/canvas/layout-grid.ts'

/** One cell in 1-based grid lines. */
type ICell = { colStart: number; colSpan: number; rowStart: number; rowSpan: number }

/** Engine surface this file relies on. */
type IEngine = {
  cells(): ReadonlyMap<string, ICell>
  move(id: string, colStart: number, rowStart: number): ReadonlyMap<string, ICell>
  resize(id: string, colSpan: number, rowSpan: number): ReadonlyMap<string, ICell>
  add(id: string, size?: { colSpan: number; rowSpan: number }): ReadonlyMap<string, ICell>
  remove(
    id: string,
    options?: { hasContent?: boolean }
  ): { removed: boolean; needsConfirmation: boolean }
  readingOrder(): readonly string[]
}

/** Builds an engine over `cells` on a grid of `columns`. */
function engine(columns: number, cells: Record<string, ICell>): IEngine {
  const Ctor = (grid as Record<string, unknown>).LayoutGridEngine as
    | (new (o: { columns: number; cells: Iterable<readonly [string, ICell]> }) => IEngine)
    | undefined
  expect(typeof Ctor, 'LayoutGridEngine is exported').toBe('function')
  return new (Ctor as NonNullable<typeof Ctor>)({ columns, cells: Object.entries(cells) })
}

/** Shorthand cell constructor. */
function cell(colStart: number, colSpan: number, rowStart: number, rowSpan: number): ICell {
  return { colStart, colSpan, rowStart, rowSpan }
}

/** True when two cells share any grid cell. */
function overlaps(a: ICell, b: ICell): boolean {
  return (
    a.colStart < b.colStart + b.colSpan &&
    b.colStart < a.colStart + a.colSpan &&
    a.rowStart < b.rowStart + b.rowSpan &&
    b.rowStart < a.rowStart + a.rowSpan
  )
}

/** Overlapping pairs in the engine state, as `a/b` strings. */
function overlapPairs(e: IEngine): string[] {
  const entries = [...e.cells()]
  const out: string[] = []
  for (let i = 0; i < entries.length; i += 1)
    for (let j = i + 1; j < entries.length; j += 1) {
      const [a, ca] = entries[i] as [string, ICell]
      const [b, cb] = entries[j] as [string, ICell]
      if (overlaps(ca, cb)) out.push(`${a}/${b}`)
    }
  return out
}

/** Deterministic PRNG (mulberry32) so the random walk is reproducible. */
function prng(seed: number): () => number {
  let s = seed >>> 0
  return () => {
    s = (s + 0x6d2b79f5) >>> 0
    let t = s
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

describe('layout grid engine', () => {
  it('snaps a board pixel to the cell under it, rounding at half a cell', () => {
    const snap = (grid as Record<string, unknown>).snapToCell as
      | ((
          p: { x: number; y: number },
          b: Record<string, number>
        ) => { colStart: number; rowStart: number })
      | undefined
    expect(typeof snap, 'snapToCell is exported').toBe('function')
    // 12 columns over 1200px with 0 gap: 100px per column; rows 80px.
    const board = { width: 1200, columns: 12, gap: 0, rowHeight: 80 }
    expect(snap?.({ x: 0, y: 0 }, board)).toEqual({ colStart: 1, rowStart: 1 })
    expect(snap?.({ x: 449, y: 39 }, board)).toEqual({ colStart: 5, rowStart: 1 })
    expect(snap?.({ x: 451, y: 41 }, board)).toEqual({ colStart: 6, rowStart: 2 })
    expect(snap?.({ x: 5000, y: -10 }, board)).toEqual({ colStart: 12, rowStart: 1 })
  })

  it('clamps placements and sizes to the grid', () => {
    const e = engine(12, { a: cell(1, 4, 1, 2) })
    e.move('a', 11, 0)
    expect(e.cells().get('a')).toEqual(cell(9, 4, 1, 2))
    e.resize('a', 20, 0)
    expect(e.cells().get('a')).toEqual(cell(1, 12, 1, 1))
  })

  it('pushes colliding regions down, in a cascade, and reports every changed cell', () => {
    const e = engine(12, { a: cell(1, 6, 1, 2), b: cell(7, 6, 1, 2), c: cell(7, 6, 3, 2) })
    const changed = e.resize('a', 12, 2)
    expect(e.cells().get('a')).toEqual(cell(1, 12, 1, 2))
    expect(e.cells().get('b')).toEqual(cell(7, 6, 3, 2))
    expect(e.cells().get('c')).toEqual(cell(7, 6, 5, 2))
    expect([...changed.keys()].sort()).toEqual(['a', 'b', 'c'])
    expect(overlapPairs(e)).toEqual([])
  })

  it('pushes the occupant down when a region moves onto it', () => {
    const e = engine(12, { a: cell(1, 6, 1, 2), b: cell(1, 6, 3, 2) })
    e.move('b', 1, 1)
    expect(e.cells().get('b')).toEqual(cell(1, 6, 1, 2))
    expect(e.cells().get('a')).toEqual(cell(1, 6, 3, 2))
  })

  it('moves regions up into free rows after a shrink or removal, never sideways', () => {
    const e = engine(12, { a: cell(1, 12, 1, 3), b: cell(4, 4, 4, 2) })
    e.resize('a', 12, 1)
    expect(e.cells().get('b')).toEqual(cell(4, 4, 2, 2))
    expect(e.remove('a').removed).toBe(true)
    expect(e.cells().get('b')).toEqual(cell(4, 4, 1, 2))
  })

  it('adds regions at the first free cell in reading order', () => {
    const e = engine(12, { a: cell(1, 6, 1, 2) })
    e.add('b', { colSpan: 6, rowSpan: 2 })
    expect(e.cells().get('b')).toEqual(cell(7, 6, 1, 2))
    e.add('c', { colSpan: 6, rowSpan: 2 })
    expect(e.cells().get('c')).toEqual(cell(1, 6, 3, 2))
    expect(e.add('d').get('d')).toBeDefined()
    expect(overlapPairs(e)).toEqual([])
  })

  it('never removes a region with content silently', () => {
    const e = engine(12, { a: cell(1, 6, 1, 2), b: cell(7, 6, 1, 2) })
    expect(e.remove('b', { hasContent: true })).toMatchObject({
      removed: false,
      needsConfirmation: true
    })
    expect(e.cells().has('b')).toBe(true)
    expect(e.remove('b', { hasContent: false })).toMatchObject({
      removed: true,
      needsConfirmation: false
    })
    expect(e.cells().has('b')).toBe(false)
  })

  it('keeps the board free of overlaps over 500 seeded random operations, deterministically', () => {
    const run = (): string => {
      const rand = prng(39)
      const e = engine(12, { r0: cell(1, 4, 1, 2), r1: cell(5, 4, 1, 2), r2: cell(9, 4, 1, 2) })
      let next = 3
      for (let i = 0; i < 500; i += 1) {
        const ids = [...e.cells().keys()]
        const id = ids[Math.floor(rand() * ids.length)] as string
        const op = Math.floor(rand() * 4)
        if (op === 0) e.move(id, 1 + Math.floor(rand() * 12), 1 + Math.floor(rand() * 8))
        else if (op === 1) e.resize(id, 1 + Math.floor(rand() * 12), 1 + Math.floor(rand() * 4))
        else if (op === 2 && ids.length < 12) e.add(`r${next++}`)
        else if (ids.length > 1) e.remove(id)
        expect(overlapPairs(e), `step ${i}`).toEqual([])
        for (const c of e.cells().values()) {
          expect(c.colStart).toBeGreaterThanOrEqual(1)
          expect(c.rowStart).toBeGreaterThanOrEqual(1)
          expect(c.colStart + c.colSpan - 1).toBeLessThanOrEqual(12)
        }
      }
      return JSON.stringify([...e.cells()])
    }
    expect(run()).toBe(run())
  })

  it('orders regions for narrow screens by row, then column', () => {
    const e = engine(12, { log: cell(1, 12, 5, 2), side: cell(9, 4, 1, 4), main: cell(1, 8, 1, 4) })
    expect(e.readingOrder()).toEqual(['main', 'side', 'log'])
  })

  it('turns one change into one undoable batch edit on the layout tree', () => {
    const request = (grid as Record<string, unknown>).layoutCellEditRequest as
      | ((layoutId: string, changed: ReadonlyMap<string, ICell>) => unknown)
      | undefined
    expect(typeof request, 'layoutCellEditRequest is exported').toBe('function')
    const changed = new Map([
      ['ops-main', cell(1, 12, 1, 4)],
      ['ops-side', cell(9, 4, 5, 4)]
    ])
    expect(request?.('ops-board', changed)).toEqual({
      command: 'batch-nodes',
      payload: {
        page: 'layout:ops-board',
        action: 'set-layer',
        layer: 'layout',
        values: { 'ops-main': cell(1, 12, 1, 4), 'ops-side': cell(9, 4, 5, 4) }
      }
    })
  })
})
