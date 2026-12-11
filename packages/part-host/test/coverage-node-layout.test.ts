import { describe, expect, it } from 'vitest'
import type { ILayoutConfig } from '../src/define.ts'
import {
  collectSlotContexts,
  gridTrackPlan,
  hasResponsiveCells,
  layoutPrimarySlot,
  layoutTreePage,
  narrowLayoutClasses,
  nodeLayoutCellClasses,
  nodeLayoutClasses,
  nodeLayoutProblems,
  readingOrder
} from '../src/node-layout.ts'
import type { INodeResponsiveLayoutSpec, IPageNode, IUnit } from '../src/scan-types.ts'

/** Grid child shape used by the reading-order and track-plan helpers. */
type IChild = {
  readonly id?: string
  readonly layout?: INodeResponsiveLayoutSpec
  readonly responsive?: Readonly<Record<string, { readonly layout?: INodeResponsiveLayoutSpec }>>
  readonly props?: Readonly<Record<string, unknown>>
}

/** Child at row `row`, column `col`, spanning `colSpan`/`rowSpan` tracks. */
function cell(id: string, row: number, col: number, extra: Partial<IChild> = {}): IChild {
  return { ...extra, id, layout: { rowStart: row, colStart: col, ...extra.layout } }
}

/** Resizable when the child declares `props.resizable`. */
function resizable(child: IChild): boolean {
  return child.props?.resizable === true
}

/** Layout config declaring `slots`. */
function layoutWithSlots(slots: unknown): ILayoutConfig {
  return { kind: 'layout', slots } as ILayoutConfig
}

describe('layout units', () => {
  it('views a layout unit tree as a page and ignores other units', () => {
    /** Layout unit with a tree and pointer locations. */
    const unit = {
      kind: 'layout',
      id: 'shell',
      path: 'layouts/shell.ts',
      config: { kind: 'layout', root: { id: 'r', part: 'box' } },
      treeLocs: new Map()
    } as unknown as IUnit
    expect(layoutTreePage(unit)).toMatchObject({
      id: 'layout:shell',
      path: 'layouts/shell.ts',
      repoPath: 'layouts/shell.ts',
      root: { id: 'r' }
    })
    expect(layoutTreePage(unit)?.pointerLocs).toBe(unit.treeLocs)
    /** Layout without tree locations and with an explicit repo path. */
    const plain = { ...unit, repoPath: 'x/layouts/shell.ts', treeLocs: undefined } as IUnit
    expect(layoutTreePage(plain)).not.toHaveProperty('pointerLocs')
    expect(layoutTreePage(plain)?.repoPath).toBe('x/layouts/shell.ts')
    expect(
      layoutTreePage({ ...unit, config: { kind: 'layout' } } as unknown as IUnit)
    ).toBeUndefined()
    expect(layoutTreePage({ ...unit, config: { kind: 'store' } } as unknown as IUnit)).toBe(
      undefined
    )
  })

  it('picks the primary slot: content, default, first declared, else content', () => {
    expect(layoutPrimarySlot(layoutWithSlots(['side', 'content']))).toBe('content')
    expect(layoutPrimarySlot(layoutWithSlots({ side: {}, default: {} }))).toBe('default')
    expect(layoutPrimarySlot(layoutWithSlots(['side', 'main']))).toBe('side')
    expect(layoutPrimarySlot(layoutWithSlots(undefined))).toBe('content')
    expect(layoutPrimarySlot(layoutWithSlots([]))).toBe('content')
  })

  it('collects the contexts above each slot placeholder', () => {
    /** Tree providing contexts on the way down to two slots. */
    const root = {
      id: 'r',
      part: 'box',
      context: 'theme',
      children: [
        { id: 'a', slot: 'side' },
        { id: 'b', part: 'box', context: 'user', children: [{ id: 'c', slot: 'content' }] }
      ]
    } as unknown as IPageNode
    /** Slot contexts collected. */
    const out = new Map<string, ReadonlySet<string>>()
    collectSlotContexts(root, new Set(['app']), out)
    expect([...(out.get('side') ?? [])]).toEqual(['app', 'theme'])
    expect([...(out.get('content') ?? [])]).toEqual(['app', 'theme', 'user'])
  })
})

describe('nodeLayoutProblems', () => {
  it('rejects non-object layers', () => {
    expect(nodeLayoutProblems(null, 'layout')).toEqual(['layout must be an object'])
    expect(nodeLayoutProblems([], 'layout')).toEqual(['layout must be an object'])
    expect(nodeLayoutProblems('grid', 'layout')).toEqual(['layout must be an object'])
  })

  it('names every invalid key and value', () => {
    expect(
      nodeLayoutProblems(
        {
          display: 'inline',
          direction: 'diagonal',
          wrap: 'maybe',
          colStart: 0,
          rowSpan: 1.5,
          gap: '  ',
          align: 3,
          extra: true
        },
        'responsive.md.layout'
      )
    ).toEqual([
      'responsive.md.layout has unknown key "extra"',
      'responsive.md.layout.display "inline" must be flex, grid, or block',
      'responsive.md.layout.direction "diagonal" must be row or column',
      'responsive.md.layout.wrap "maybe" must be nowrap or wrap',
      'responsive.md.layout.colStart must be a positive integer',
      'responsive.md.layout.rowSpan must be a positive integer',
      'responsive.md.layout.gap must be a non-empty string',
      'responsive.md.layout.align must be a non-empty string'
    ])
    expect(
      nodeLayoutProblems({ display: 'grid', direction: 'row', wrap: 'wrap', colSpan: 2 }, 'layout')
    ).toEqual([])
  })
})

describe('layout classes', () => {
  it('translates container and cell keys into utility classes', () => {
    expect(
      nodeLayoutClasses({
        display: 'grid',
        direction: 'column',
        wrap: 'wrap',
        columns: '12',
        rowHeight: '4rem',
        gap: '4',
        align: 'center',
        justify: 'between',
        padding: '--s4',
        margin: '1px 2px',
        colStart: 2,
        colSpan: 3,
        rowStart: 1,
        rowSpan: 2
      })
    ).toEqual([
      'grid',
      'flex-col',
      'flex-wrap',
      'grid-cols-12',
      'auto-rows-[4rem]',
      'gap-4',
      'items-center',
      'justify-between',
      'p-(--s4)',
      'm-[1px_2px]',
      'col-start-2',
      'col-span-3',
      'row-start-1',
      'row-span-2'
    ])
    expect(
      nodeLayoutClasses({
        display: 'table' as never,
        direction: 'row',
        wrap: 'nowrap',
        columns: '1fr 2fr',
        gap: '2.5',
        align: 'diagonal',
        justify: 'nowhere'
      })
    ).toEqual(['flex-row', 'flex-nowrap', 'grid-cols-[1fr_2fr]', 'gap-2.5'])
    expect(
      nodeLayoutClasses({ columns: ' ', rowHeight: '', gap: '', padding: '', margin: '' })
    ).toEqual([])
    expect(nodeLayoutClasses(undefined)).toEqual([])
    expect(nodeLayoutClasses(null as never)).toEqual([])
    expect(nodeLayoutCellClasses({ colStart: 1, rowSpan: 0 }, 'md:')).toEqual(['md:col-start-1'])
    expect(nodeLayoutCellClasses(undefined)).toEqual([])
  })

  it('detects breakpoint cells', () => {
    expect(hasResponsiveCells(undefined)).toBe(false)
    expect(hasResponsiveCells(null as never)).toBe(false)
    expect(hasResponsiveCells({ md: { layout: { gap: '4' } }, sm: undefined })).toBe(false)
    expect(hasResponsiveCells({ md: { layout: { colSpan: 2 } } })).toBe(true)
  })

  it('stacks grid regions on narrow screens', () => {
    expect(
      narrowLayoutClasses({
        layout: { display: 'grid', columns: '3', rowHeight: '5rem', colStart: 1 }
      })
    ).toEqual([
      'max-md:grid-cols-1',
      'max-md:auto-rows-auto',
      'max-md:col-start-auto',
      'max-md:col-span-full',
      'max-md:row-start-auto'
    ])
    expect(narrowLayoutClasses({ layout: { display: 'flex', rowHeight: '5rem' } })).toEqual([])
    expect(narrowLayoutClasses({ layout: { display: 'grid', rowHeight: ' ' } })).toEqual([])
    expect(narrowLayoutClasses({})).toEqual([])
    expect(narrowLayoutClasses({ layout: null as never })).toEqual([])
  })
})

describe('readingOrder', () => {
  it('orders fully placed children by row then column', () => {
    /** Children declared out of reading order, two sharing a cell, one row skipped. */
    const children = [
      cell('d', 4, 1),
      cell('b', 1, 3),
      cell('a', 1, 1),
      cell('c', 2, 2),
      cell('c2', 2, 2)
    ]
    expect(readingOrder(children).map((c) => c.id)).toEqual(['a', 'b', 'c', 'c2', 'd'])
  })

  it('keeps DOM order when any child lacks a start cell', () => {
    /** Children where one is auto-placed. */
    const children = [cell('b', 2, 1), { id: 'auto', layout: { colSpan: 2 } }, cell('a', 1, 1)]
    expect(readingOrder(children)).toBe(children)
    /** Children where one has no layout at all. */
    const bare = [cell('b', 2, 1), { id: 'bare' }]
    expect(readingOrder(bare)).toBe(bare)
  })
})

describe('gridTrackPlan', () => {
  it('returns undefined for non-grid containers and grids without resizable regions', () => {
    expect(gridTrackPlan({ layout: { display: 'flex' } }, resizable)).toBeUndefined()
    expect(gridTrackPlan({}, resizable)).toBeUndefined()
    expect(
      gridTrackPlan(
        { layout: { display: 'grid', columns: '3' }, children: [cell('a', 1, 1)] },
        resizable
      )
    ).toBeUndefined()
    expect(gridTrackPlan({ layout: { display: 'grid' } }, resizable)).toBeUndefined()
  })

  it('plans column tracks for resizable regions and docks the last one', () => {
    /** Three-column grid with a left and a right resizable region. */
    const plan = gridTrackPlan(
      {
        layout: { display: 'grid', columns: '4' },
        children: [
          cell('left', 1, 1, { props: { resizable: true } }),
          cell('main', 1, 2, { layout: { colSpan: 2 } }),
          cell('right', 1, 4, { props: { resizable: true } }),
          // Overlaps `left`, so it keeps sizing itself.
          cell('overlap', 2, 1, { props: { resizable: true } }),
          // Ends past the last column.
          cell('wide', 2, 3, { layout: { colSpan: 3 }, props: { resizable: true } }),
          // Has breakpoint cells.
          cell('bp', 3, 2, {
            props: { resizable: true },
            responsive: { md: { layout: { colStart: 1 } } }
          }),
          // Resizes rows, not columns.
          cell('rowish', 3, 3, { props: { resizable: true, axis: 'y' } }),
          // No id.
          { layout: { rowStart: 1, colStart: 3 }, props: { resizable: true } },
          // No start column.
          { id: 'nocol', layout: { rowStart: 1 }, props: { resizable: true } }
        ]
      },
      resizable
    )
    expect(plan?.containerClasses).toEqual([
      'md:grid-cols-[var(--track-left,repeat(1,minmax(0,1fr)))_repeat(2,minmax(0,1fr))_var(--track-right,repeat(1,minmax(0,1fr)))]'
    ])
    expect(plan?.regions.get('left')).toEqual({ trackVar: '--track-left' })
    expect(plan?.regions.get('right')).toEqual({ trackVar: '--track-right', edge: 'start' })
    expect(plan?.regions.size).toBe(2)
  })

  it('plans row tracks from the row height with custom track names', () => {
    /** Grid with row height and one resizable middle row region. */
    const plan = gridTrackPlan(
      {
        layout: { display: 'grid', rowHeight: '3rem auto' },
        children: [
          cell('top', 1, 1),
          cell('mid', 2, 1, { props: { resizable: true, axis: 'y' } }),
          cell('low', 3, 1, { layout: { rowSpan: 2 } })
        ]
      },
      resizable,
      (child) => `row-${child.id}`
    )
    expect(plan?.containerClasses).toEqual([
      'md:grid-rows-[repeat(1,3rem_auto)_var(--track-row-mid,repeat(1,3rem_auto))_repeat(2,3rem_auto)]'
    ])
    expect(plan?.regions.get('mid')).toEqual({ trackVar: '--track-row-mid' })
  })
})
