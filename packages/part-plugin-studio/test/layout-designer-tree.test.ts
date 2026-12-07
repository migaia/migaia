/**
 * Layout designer tree operations: the editor projects the regions of a custom layout tree for the
 * designer, applies each designer action back onto the tree, and prepares the tree for saving. The
 * node `data` patch and literal bilingual labels are covered here because the designer relies on
 * them for regions that are not saved yet.
 */
import { describe, expect, it } from 'vitest'
import {
  applyDesignerTreeAction,
  applyNodePatch,
  designerGrid,
  designerRegions,
  layoutIdFromName,
  layoutSlotsOf,
  newLayoutRoot,
  resolveI18nField,
  stripLiteralLabels,
  type INode,
  type IUnit
} from '../src/runtime-entry.ts'
import { buildOptimisticLayoutCss } from '../src/studio-helpers/optimistic-preview.ts'

/** Ops board tree: main card (content slot), side scale region, log native region. */
function board(): INode {
  return {
    id: 'grid',
    part: 'layout:grid',
    layout: { display: 'grid', columns: '12', rowHeight: '80px', gap: '--s4' },
    children: [
      {
        id: 'main',
        part: 'layout:card-region',
        aria: { label: { $t: 'common:layouts.board.main.aria.label' } },
        layout: { colStart: 1, colSpan: 8, rowStart: 1, rowSpan: 4 },
        children: [{ slot: 'content' }]
      },
      {
        id: 'side',
        part: 'layout:scale-region',
        props: { axis: 'x', minWidth: 200 },
        aria: { label: { zh: '侧栏', en: 'Side' } },
        layout: { colStart: 9, colSpan: 4, rowStart: 1, rowSpan: 4 },
        responsive: { mobile: { layout: { colStart: 1, colSpan: 12, rowStart: 5, rowSpan: 4 } } },
        children: [{ slot: 'side' }]
      },
      {
        id: 'log',
        part: 'layout:native-region',
        layout: { colStart: 1, colSpan: 12, rowStart: 5, rowSpan: 2 },
        children: [{ slot: 'log' }]
      }
    ]
  } as unknown as INode
}

/** Messages unit holding the main region label. */
const UNITS: readonly IUnit[] = [
  {
    kind: 'messages',
    id: 'common',
    path: 'messages/common.ts',
    config: {
      defaultLocale: 'en',
      catalogs: {
        en: { 'layouts.board.main.aria.label': 'Main' },
        zh: { 'layouts.board.main.aria.label': '主内容' }
      }
    }
  }
]

/** Region children of a tree root; fails the test when an action returned no tree. */
function regionsOf(root: INode | undefined): readonly INode[] {
  if (root === undefined) throw new Error('designer action returned no tree')
  return (root.children ?? []) as readonly INode[]
}

describe('layout designer tree', () => {
  it('projects regions with label, kind, cell, primary flag, content and scale settings', () => {
    const regions = designerRegions(board(), {
      units: UNITS,
      locale: 'zh',
      deviceWidth: 'desktop',
      layoutId: 'board',
      pages: [{ id: 'orders', layout: 'board' }, { id: 'home' }]
    })
    expect(regions.map((r) => [r.id, r.label, r.kind, r.primary, r.hasContent])).toEqual([
      ['main', '主内容', 'card', true, true],
      ['side', '侧栏', 'scale', false, false],
      ['log', '', 'native', false, false]
    ])
    expect(regions[0]?.cell).toEqual({ colStart: 1, colSpan: 8, rowStart: 1, rowSpan: 4 })
    expect(regions[1]).toMatchObject({ axis: 'x', minWidth: '200', minHeight: '' })
  })

  it('reads breakpoint cells at a narrower device width and marks filled slots as content', () => {
    const regions = designerRegions(board(), {
      units: UNITS,
      locale: 'en',
      deviceWidth: 'mobile',
      layoutId: 'board',
      pages: [{ id: 'orders', layout: 'board', layoutSlots: { side: { id: 'x', part: 'p' } } }]
    })
    expect(regions[1]?.cell).toEqual({ colStart: 1, colSpan: 12, rowStart: 5, rowSpan: 4 })
    expect(regions[0]?.cell.colSpan).toBe(8)
    expect(regions.map((r) => r.hasContent)).toEqual([true, true, false])
    expect(regions[0]?.label).toBe('Main')
  })

  it('reads the grid columns, the gap in px through the spacing steps, and the row height', () => {
    const steps = [
      { token: '--s3', px: 12 },
      { token: '--s4', px: 16 }
    ]
    expect(designerGrid(board(), steps)).toEqual({ columns: 12, gapPx: 16, rowHeightPx: 80 })
    expect(designerGrid(newLayoutRoot(), steps).columns).toBe(12)
  })

  it('writes cells to the base layout on desktop and to the breakpoint layout otherwise', () => {
    const cells = { main: { colStart: 1, colSpan: 6, rowStart: 1, rowSpan: 2 } }
    const desktop = applyDesignerTreeAction(board(), { type: 'cells', cells }, 'desktop')
    expect(regionsOf(desktop)[0]?.layout).toEqual(cells.main)
    const tablet = applyDesignerTreeAction(board(), { type: 'cells', cells }, 'tablet')
    expect(regionsOf(tablet)[0]?.layout).toEqual({
      colStart: 1,
      colSpan: 8,
      rowStart: 1,
      rowSpan: 4
    })
    expect(regionsOf(tablet)[0]?.responsive?.tablet?.layout).toEqual(cells.main)
  })

  it('adds card regions with their own slot, the first one taking the content slot', () => {
    const empty = newLayoutRoot()
    const added = applyDesignerTreeAction(
      empty,
      {
        type: 'add',
        regions: [
          { id: 'region-1', cell: { colStart: 1, colSpan: 4, rowStart: 1, rowSpan: 2 } },
          { id: 'region-2', cell: { colStart: 5, colSpan: 4, rowStart: 1, rowSpan: 2 } }
        ]
      },
      'desktop'
    )
    expect(regionsOf(added).map((n) => [n.id, n.part, n.children])).toEqual([
      ['region-1', 'layout:card-region', [{ slot: 'content' }]],
      ['region-2', 'layout:card-region', [{ slot: 'region-2' }]]
    ])
    expect(layoutSlotsOf(added!)).toEqual({ content: { required: true }, 'region-2': {} })
  })

  it('removes regions and moves their slots to the region that keeps the content', () => {
    const cells = { log: { colStart: 1, colSpan: 12, rowStart: 1, rowSpan: 2 } }
    const removed = applyDesignerTreeAction(
      board(),
      { type: 'remove', ids: ['main'], cells, moveContentTo: 'log' },
      'desktop'
    )
    expect(regionsOf(removed).map((n) => n.id)).toEqual(['side', 'log'])
    expect(regionsOf(removed)[1]?.children).toEqual([{ slot: 'log' }, { slot: 'content' }])
    expect(regionsOf(removed)[1]?.layout).toEqual(cells.log)
  })

  it('swaps the region part by kind and keeps scale props only on scale regions', () => {
    const scaled = applyDesignerTreeAction(
      board(),
      { type: 'kind', id: 'log', kind: 'scale' },
      'desktop'
    )
    expect(regionsOf(scaled)[2]).toMatchObject({
      part: 'layout:scale-region',
      props: { axis: 'x' }
    })
    const carded = applyDesignerTreeAction(
      board(),
      { type: 'kind', id: 'side', kind: 'card' },
      'desktop'
    )
    expect(regionsOf(carded)[1]?.part).toBe('layout:card-region')
    expect(regionsOf(carded)[1]?.props).toBeUndefined()
  })

  it('maps the draggable kinds to their region parts and keeps scale props on drag-scale', () => {
    const dragged = applyDesignerTreeAction(
      board(),
      { type: 'kind', id: 'log', kind: 'draggable' },
      'desktop'
    )
    expect(regionsOf(dragged)[2]?.part).toBe('layout:drag-region')
    expect(regionsOf(dragged)[2]?.props).toBeUndefined()
    const both = applyDesignerTreeAction(
      board(),
      { type: 'kind', id: 'side', kind: 'dragScale' },
      'desktop'
    )
    expect(regionsOf(both)[1]).toMatchObject({
      part: 'layout:drag-scale-region',
      props: { axis: 'x', minWidth: 200 }
    })
    expect(
      designerRegions(both as INode, {
        units: UNITS,
        locale: 'en',
        deviceWidth: 'desktop',
        layoutId: 'board',
        pages: []
      }).map((r) => [r.id, r.kind, r.minWidth])
    ).toEqual([
      ['main', 'card', ''],
      ['side', 'dragScale', '200'],
      ['log', 'native', '']
    ])
    const carded = applyDesignerTreeAction(
      both as INode,
      { type: 'kind', id: 'side', kind: 'card' },
      'desktop'
    )
    expect(regionsOf(carded)[1]?.props).toBeUndefined()
  })

  it('moves the content slot to the chosen primary region', () => {
    const next = applyDesignerTreeAction(board(), { type: 'primary', id: 'log' }, 'desktop')
    expect(regionsOf(next).map((n) => n.children)).toEqual([
      [{ slot: 'log' }],
      [{ slot: 'side' }],
      [{ slot: 'content' }]
    ])
  })

  it('leaves the tree alone when the chosen region already holds the content', () => {
    expect(applyDesignerTreeAction(board(), { type: 'primary', id: 'main' }, 'desktop')).toBe(
      undefined
    )
  })

  it('renames a region and refuses ids that are taken or not kebab-case', () => {
    const renamed = applyDesignerTreeAction(
      board(),
      { type: 'rename', id: 'side', next: 'ops-side' },
      'desktop'
    )
    expect(regionsOf(renamed)[1]?.id).toBe('ops-side')
    expect(
      applyDesignerTreeAction(board(), { type: 'rename', id: 'side', next: 'log' }, 'desktop')
    ).toBe(undefined)
    expect(
      applyDesignerTreeAction(board(), { type: 'rename', id: 'side', next: 'Bad Id' }, 'desktop')
    ).toBe(undefined)
  })

  it('sets and removes the scale settings as typed props', () => {
    const set = applyDesignerTreeAction(
      board(),
      { type: 'scale', id: 'side', axis: 'y', minHeight: 120, minWidth: null },
      'desktop'
    )
    expect(regionsOf(set)[1]?.props).toEqual({ axis: 'y', minHeight: 120 })
  })

  it('sets the grid columns and gap token on the container', () => {
    const next = applyDesignerTreeAction(
      board(),
      { type: 'grid', columns: 6, gap: '--s3' },
      'desktop'
    )
    expect(next?.layout).toMatchObject({ display: 'grid', columns: '6', gap: '--s3' })
  })

  it('strips literal labels before saving and returns them for the messages catalog', () => {
    const { root, labels } = stripLiteralLabels(board())
    expect(labels).toEqual([{ nodeId: 'side', name: 'label', zh: '侧栏', en: 'Side' }])
    expect(regionsOf(root)[1]?.aria).toBeUndefined()
    expect(regionsOf(root)[0]?.aria).toEqual({
      label: { $t: 'common:layouts.board.main.aria.label' }
    })
  })

  it('strips every literal accessibility text, on the grid container too', () => {
    const tree = {
      ...board(),
      aria: { label: { zh: '运营看板', en: 'Ops board' } }
    } as unknown as INode
    const withDescription = applyNodePatch({ id: 'layout:', root: tree }, 'log', {
      op: 'aria',
      name: 'description',
      value: { zh: '日志', en: 'Log' }
    })
    const { root, labels } = stripLiteralLabels(withDescription!.root)
    expect(labels).toEqual([
      { nodeId: 'grid', name: 'label', zh: '运营看板', en: 'Ops board' },
      { nodeId: 'side', name: 'label', zh: '侧栏', en: 'Side' },
      { nodeId: 'log', name: 'description', zh: '日志', en: 'Log' }
    ])
    expect(JSON.stringify(root)).not.toMatch(/运营看板|侧栏|日志/)
  })

  it('derives a unique kebab-case layout id from the English name', () => {
    expect(layoutIdFromName('Ops board', new Set())).toBe('ops-board')
    expect(layoutIdFromName('Ops board', new Set(['ops-board', 'ops-board-2']))).toBe('ops-board-3')
    expect(layoutIdFromName('运营', new Set())).toBe('layout')
  })

  it('sets and removes one data attribute through the data patch', () => {
    const page = { id: 'p', root: board() }
    const set = applyNodePatch(page, 'main', { op: 'data', name: 'panel', value: 'orders' })
    expect(regionsOf(set!.root)[0]?.data).toEqual({ panel: 'orders' })
    const cleared = applyNodePatch(set!, 'main', { op: 'data', name: 'panel', value: undefined })
    expect(regionsOf(cleared!.root)[0]?.data).toBeUndefined()
  })

  it('gives an added region a slot no other region holds, even after a rename', () => {
    const renamed = applyDesignerTreeAction(
      board(),
      { type: 'rename', id: 'log', next: 'events' },
      'desktop'
    )
    const added = applyDesignerTreeAction(
      renamed!,
      {
        type: 'add',
        regions: [{ id: 'log', cell: { colStart: 1, colSpan: 12, rowStart: 7, rowSpan: 1 } }]
      },
      'desktop'
    )
    const slots = regionsOf(added!).flatMap((r) =>
      ((r.children ?? []) as unknown as readonly { readonly slot: string }[]).map((c) => c.slot)
    )
    expect(new Set(slots).size).toBe(slots.length)
    expect(Object.keys(layoutSlotsOf(added!))).toHaveLength(4)
  })

  it('builds optimistic preview CSS for a layout tree whose regions hold slot placeholders', () => {
    const css = buildOptimisticLayoutCss({ id: 'layout:', root: board() })
    expect(css).not.toContain('undefined')
  })

  it('reads a literal bilingual label that is not in a messages catalog yet', () => {
    expect(resolveI18nField(UNITS, { zh: '侧栏', en: 'Side' })).toMatchObject({
      isMessageRef: false,
      zh: '侧栏',
      en: 'Side'
    })
  })
})
