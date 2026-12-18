/**
 * The layout designer is composed in `pages/editor.json` around the `studio:layout-board` drag
 * surface. The designer view gives the typed-field rows (names, grid settings, the selected
 * region's cell, id and scale sizes), the region inspector state and the removal confirmation;
 * `planDesignerCommit` turns one committed field into the action the editor applies.
 */
import { describe, expect, it } from 'vitest'
import { computeDesignerView } from '../metadata/derives/designer-view.ts'
import {
  planDesignerCommit,
  type IDesignerCommitInput
} from '../metadata/helpers/designer-commit.ts'
import { initial as designerInitial, type IDesignerState } from '../metadata/stores/designer.ts'
import type { IPage, IState } from '../metadata/types.ts'
import { readComposed } from '../../part-console/test/composed-metadata.ts'

/** Saved layout tree page: a primary card region and a scale region beside it. */
const TREE_PAGE = {
  id: 'layout:board',
  root: {
    id: 'grid',
    part: 'layout:grid',
    layout: { display: 'grid', columns: '12', rowHeight: '80px' },
    children: [
      {
        id: 'main',
        part: 'layout:card-region',
        layout: { colStart: 1, colSpan: 8, rowStart: 1, rowSpan: 1 },
        children: [{ slot: 'content' }]
      },
      {
        id: 'side',
        part: 'layout:scale-region',
        layout: { colStart: 9, colSpan: 4, rowStart: 1, rowSpan: 1 },
        props: { axis: 'y', minWidth: 120 },
        children: [{ slot: 'side' }]
      }
    ]
  }
} as unknown as IPage

/** Project state with one page that uses the layout and fills its side slot. */
const STATE = {
  units: [],
  pages: [{ id: 'orders', layout: 'board', layoutSlots: { side: [] } }]
} as unknown as IState

/** Designer view of the saved layout with `selected` picked and `designer` overrides. */
function view(selected: string, designer: Partial<IDesignerState> = {}) {
  return computeDesignerView({
    designer: { ...designerInitial, open: true, layoutId: 'board', ...designer },
    draft: { page: TREE_PAGE, selected },
    project: { state: STATE, codeData: { code: 'export default {}', path: 'layouts/board.ts' } },
    ui: { locale: 'en', deviceWidth: 'desktop' }
  })
}

/** Saved layout tree page whose side region is a drag-scale region. */
const DRAG_SCALE_PAGE = {
  ...TREE_PAGE,
  root: {
    ...TREE_PAGE.root,
    children: [
      TREE_PAGE.root.children?.[0],
      { ...TREE_PAGE.root.children?.[1], part: 'layout:drag-scale-region' }
    ]
  }
} as unknown as IPage

/** Test ids of the rows `rows`. */
function testIds(rows: readonly { readonly testId: string }[]): readonly string[] {
  return rows.map((row) => row.testId)
}

describe('designer view', () => {
  it('shows the scale fields of a drag-scale region and offers every kind', () => {
    /** View with the drag-scale region selected. */
    const side = computeDesignerView({
      designer: { ...designerInitial, open: true, layoutId: 'board' },
      draft: { page: DRAG_SCALE_PAGE, selected: 'side' },
      project: { state: STATE, codeData: { code: 'export default {}', path: 'layouts/board.ts' } },
      ui: { locale: 'zh', deviceWidth: 'desktop' }
    })
    expect(side.kindValue).toBe('dragScale')
    expect(side.isScale).toBe(true)
    expect(side.kindOptions.map((o) => [o.value, o.disabled, o.label.includes('待支持')])).toEqual([
      ['card', false, false],
      ['native', false, false],
      ['scale', false, false],
      ['draggable', false, false],
      ['dragScale', false, false]
    ])
  })

  it('lists the layout fields with their stored values, a typed value winning', () => {
    /** View while the column count is being typed. */
    const typed = view('main', { nameEn: 'Board', fields: { columns: '6' } })
    expect(testIds(typed.fieldRows)).toEqual([
      'layout-name-zh',
      'layout-name-en',
      'layout-columns',
      'layout-region-count',
      'layout-gap'
    ])
    expect(typed.fieldRows.map((row) => row.value)).toEqual(['', 'Board', '6', '2', '0'])
  })

  it('shows the selected region in the inspector, with the scale fields of a scale region', () => {
    /** View with the scale region selected. */
    const side = view('side')
    expect(side.hasRegion).toBe(true)
    expect(side.regionId).toBe('side')
    expect(side.cellRows.map((row) => [row.testId, row.value])).toEqual([
      ['region-x', '8'],
      ['region-y', '0'],
      ['region-w', '4'],
      ['region-h', '1']
    ])
    expect(side.kindValue).toBe('scale')
    expect(side.kindOptions.filter((option) => option.disabled).map((o) => o.value)).toEqual([])
    expect(side.isScale).toBe(true)
    expect(side.axisRows.map((row) => [row.testId, row.pressed])).toEqual([
      ['scale-axis-x', false],
      ['scale-axis-y', true]
    ])
    expect(side.scaleRows.map((row) => [row.testId, row.value])).toEqual([
      ['scale-min-width', '120'],
      ['scale-min-height', '']
    ])
    expect(view('main').isScale).toBe(false)
    expect(view('main').primaryPressed).toBe(true)
    expect(view('nothing').hasRegion).toBe(false)
  })

  it('labels each board tile, falling back to its position, and marks the primary region', () => {
    expect(view('main').regions.map((region) => [region.title, region.caption])).toEqual([
      ['Region 1', 'main · Holds the page content'],
      ['Region 2', 'side']
    ])
  })

  it('offers the pages to apply the saved layout to, "none" first, and the saved source', () => {
    /** View of the saved layout. */
    const saved = view('main')
    expect(saved.hasLayout).toBe(true)
    expect(saved.pageOptions[0]?.value).toBe(saved.noPageValue)
    expect(saved.applyValue).toBe('orders')
    expect(saved.code).toBe('export default {}')
    expect(view('main', { layoutId: '' }).hasLayout).toBe(false)
  })

  it("shows no source until the loaded source is the layout's own file", () => {
    /** View right after a save names the layout, while the page\'s code is still the loaded one. */
    const stale = computeDesignerView({
      designer: { ...designerInitial, open: true, layoutId: 'board' },
      draft: { page: TREE_PAGE, selected: 'main' },
      project: { state: STATE, codeData: { code: '// GENERATED page code' } },
      ui: { locale: 'en', deviceWidth: 'desktop' }
    })
    expect([stale.code, stale.codePath]).toEqual(['', ''])
    /** View while another layout\'s file is still the loaded one. */
    const other = view('main', { layoutId: 'ops' })
    expect([other.code, other.codePath]).toEqual(['', ''])
  })

  it('asks before removing regions that hold page content', () => {
    expect(view('main').removalOpen).toBe(false)
    /** View with a removal waiting for confirmation. */
    const asking = view('main', { removal: { kind: 'count', count: 1 } })
    expect(asking.removalOpen).toBe(true)
    expect(asking.removalTitle).not.toBe(
      view('main', { removal: { kind: 'delete', id: 'side' } }).removalTitle
    )
  })

  it('wraps the node inspector in place while closed', () => {
    /** Closed designer. */
    const closed = computeDesignerView({
      designer: designerInitial,
      draft: { page: undefined, selected: undefined },
      project: { state: STATE, codeData: { code: '' } },
      ui: { locale: 'en', deviceWidth: 'desktop' }
    })
    expect(closed.open).toBe(false)
    expect(closed.shellClass).toBe('contents')
    expect(closed.asideClass).toBe('contents')
    expect(view('main').shellClass).not.toBe('contents')
  })
})

/** Commit input of the saved layout with `selected` picked. */
function commitInput(selected: string): IDesignerCommitInput {
  /** View the input is read from. */
  const shown = view(selected)
  return {
    columns: shown.columns,
    gapPx: 8,
    gapSteps: [
      { token: '--s2', px: 8 },
      { token: '--s4', px: 16 }
    ],
    regions: shown.regions,
    selected,
    names: { zh: '', en: 'Board' }
  }
}

describe('designer commit', () => {
  it('turns grid fields into grid actions, snapping the gap to a spacing step', () => {
    expect(planDesignerCommit(commitInput('main'), 'columns', '6')).toEqual({
      kind: 'write',
      action: { type: 'grid', columns: 6 }
    })
    expect(planDesignerCommit(commitInput('main'), 'columns', '0').kind).toBe('none')
    expect(planDesignerCommit(commitInput('main'), 'gap', '15')).toEqual({
      kind: 'write',
      action: { type: 'grid', gap: '--s4' }
    })
    expect(planDesignerCommit(commitInput('main'), 'gap', '9').kind).toBe('none')
  })

  it('adds regions, and asks before a count that removes a region holding content', () => {
    expect(planDesignerCommit(commitInput('main'), 'count', '3')).toMatchObject({
      kind: 'write',
      action: { type: 'add', regions: [{ id: 'region-3' }] }
    })
    expect(planDesignerCommit(commitInput('main'), 'count', '1')).toEqual({
      kind: 'confirm',
      removal: { kind: 'count', count: 1 }
    })
  })

  it('resizes the selected region through the grid engine and renames it', () => {
    expect(planDesignerCommit(commitInput('side'), 'w', '2')).toEqual({
      kind: 'write',
      action: {
        type: 'cells',
        cells: { side: { colStart: 9, colSpan: 2, rowStart: 1, rowSpan: 1 } }
      }
    })
    expect(planDesignerCommit(commitInput('side'), 'regionId', ' aside ')).toEqual({
      kind: 'write',
      action: { type: 'rename', id: 'side', next: 'aside' }
    })
    expect(planDesignerCommit(commitInput('side'), 'regionId', 'side').kind).toBe('none')
  })

  it('sets or clears a scale size, and commits names', () => {
    expect(planDesignerCommit(commitInput('side'), 'minHeight', '64.4')).toEqual({
      kind: 'write',
      action: { type: 'scale', id: 'side', minHeight: 64 }
    })
    expect(planDesignerCommit(commitInput('side'), 'minWidth', '')).toEqual({
      kind: 'write',
      action: { type: 'scale', id: 'side', minWidth: null }
    })
    expect(planDesignerCommit(commitInput('main'), 'nameZh', '看板')).toEqual({
      kind: 'names',
      zh: '看板',
      en: 'Board'
    })
  })

  it('asks before deleting a region holding content, and moves its content when confirmed', () => {
    expect(planDesignerCommit(commitInput('side'), 'delete', '')).toEqual({
      kind: 'confirm',
      removal: { kind: 'delete', id: 'side' }
    })
    expect(
      planDesignerCommit(
        { ...commitInput('side'), removal: { kind: 'delete', id: 'side' } },
        'confirm',
        ''
      )
    ).toEqual({
      kind: 'write',
      action: { type: 'remove', ids: ['side'], cells: {}, moveContentTo: 'main' }
    })
  })
})

/** Loose metadata node shape read from page JSON. */
type IPageNode = {
  readonly id?: string
  readonly part?: string
  readonly props?: Readonly<Record<string, unknown>>
  readonly children?: readonly IPageNode[]
}

/** Returns the node with `id` below `node`, or undefined. */
function findNode(node: unknown, id: string): IPageNode | undefined {
  if (Array.isArray(node)) {
    for (const entry of node) {
      /** Match inside this array entry. */
      const hit = findNode(entry, id)
      if (hit !== undefined) return hit
    }
    return undefined
  }
  if (node === null || typeof node !== 'object') return undefined
  if ((node as IPageNode).id === id) return node as IPageNode
  for (const value of Object.values(node)) {
    /** Match inside this field. */
    const hit = findNode(value, id)
    if (hit !== undefined) return hit
  }
  return undefined
}

/** Test ids written literally below `node`. */
function literalTestIds(node: unknown, out: Set<string> = new Set()): Set<string> {
  if (Array.isArray(node)) {
    for (const entry of node) literalTestIds(entry, out)
    return out
  }
  if (node === null || typeof node !== 'object') return out
  /** Test id of this node, when a plain string. */
  const testId = (node as IPageNode).props?.testId
  if (typeof testId === 'string') out.add(testId)
  for (const value of Object.values(node)) literalTestIds(value, out)
  return out
}

/** The editor page node tree. */
const EDITOR_PAGE: unknown = JSON.parse(
  readComposed(new URL('../metadata/pages/editor.json', import.meta.url))
)

describe('designer composition', () => {
  it('draws the board with the drag surface part and keeps the node inspector inside', () => {
    /** Designer shell node. */
    const shell = findNode(EDITOR_PAGE, 'layout-designer')
    expect(shell?.part).toBe('shadcn:stack')
    expect(findNode(shell, 'layout-board')?.part).toBe('studio:layout-board')
    expect(findNode(shell, 'inspect-panel')).toBeDefined()
  })

  it('keeps the test id of every designer control', () => {
    /** Literal test ids of the shell. */
    const ids = literalTestIds(findNode(EDITOR_PAGE, 'layout-designer'))
    for (const id of [
      'layout-board',
      'layout-region-inspector',
      'region-id',
      'region-kind',
      'region-primary',
      'region-delete',
      'layout-save',
      'layout-apply-page',
      'layout-code',
      'layout-code-path',
      'layout-designer-close',
      'layout-removal-confirm',
      'layout-removal-cancel'
    ])
      expect(ids, id).toContain(id)
  })
})
