/**
 * The canvas right-click menu and dot grid are composed in `pages/editor.json` around the
 * `studio:canvas` frame leaf. A right click on the canvas selects the node under the pointer and
 * opens the same `shadcn:context-menu` structure menu as an outline row, whose entries the outline
 * view gives for the selected node; "save as fragment" opens the editor's save dialog. The dot grid
 * is a plain layer shown while the grid toggle is on.
 */
import { describe, expect, it } from 'vitest'
import { computeOutlineView } from '../metadata/derives/outline-view.ts'
import type { IPage, IState } from '../metadata/types.ts'
import { readComposed } from '../../part-console/test/composed-metadata.ts'

/** Loose metadata node shape read from page JSON. */
type IPageNode = {
  readonly id?: string
  readonly part?: string
  readonly props?: Readonly<Record<string, unknown>>
  readonly bind?: Readonly<Record<string, unknown>>
  readonly when?: unknown
  readonly on?: Readonly<Record<string, unknown>>
  readonly slots?: Readonly<Record<string, IPageNode>>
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

/** The editor page node tree. */
const EDITOR_PAGE: unknown = JSON.parse(
  readComposed(new URL('../metadata/pages/editor.json', import.meta.url))
)

/** Page with two children under the root. */
const PAGE = {
  id: 'orders',
  root: {
    id: 'root',
    part: 'x:box',
    children: [
      { id: 'a', part: 'x:box' },
      { id: 'b', part: 'x:box' }
    ]
  }
} as unknown as IPage

/** Outline view with `selected` picked. */
function outline(selected: string | undefined) {
  return computeOutlineView({
    draft: { page: PAGE, selected, hovered: undefined, multiSelectMode: false },
    project: { projectId: 'p', projects: [], state: { units: [] } as unknown as IState },
    ui: { locale: 'en' }
  })
}

describe('canvas menu entries', () => {
  it('gives the selected node the menu entries of its outline row', () => {
    /** View with the second child selected. */
    const view = outline('b')
    /** Outline row of that child. */
    const row = view.rows.find((r) => r.nodeId === 'b' && !r.isSlot)
    expect(view.selectedMenuItems).toEqual(row?.menuItems)
    expect(view.selectedMenuItems.find((item) => item.value === 'move-down')?.disabled).toBe(true)
    expect(outline(undefined).selectedMenuItems).toEqual([])
  })
})

describe('canvas menu composition', () => {
  it('wraps the canvas in the structure context menu', () => {
    /** Canvas menu node. */
    const menu = findNode(EDITOR_PAGE, 'canvas-menu')
    expect(menu?.part).toBe('shadcn:context-menu')
    expect(menu?.bind?.items).toEqual({ derive: 'outline-view', select: 'selectedMenuItems' })
    expect(findNode(menu?.slots?.trigger, 'canvas-stage')?.part).toBe('studio:canvas')
    /** Steps of a picked entry. */
    const steps = (menu?.on?.select as { readonly steps?: readonly unknown[] } | undefined)?.steps
    expect(steps).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ effect: 'structure-op', args: { op: 'move', delta: -1 } }),
        expect.objectContaining({ set: { store: 'ui', select: 'fragmentSaveOpen' }, value: true }),
        expect.objectContaining({ effect: 'remove-node' })
      ])
    )
  })

  it('leaves the structure actions to the menu and the grid to a plain layer', () => {
    /** Canvas node. */
    const canvas = findNode(EDITOR_PAGE, 'canvas-stage')
    expect(Object.keys(canvas?.on ?? {})).not.toContain('structureAction')
    expect(Object.keys(canvas?.on ?? {})).not.toContain('removeNode')
    expect(canvas?.bind).not.toHaveProperty('showGrid')
    expect(findNode(EDITOR_PAGE, 'canvas-dot-grid')).toMatchObject({
      part: 'shadcn:stack',
      when: { store: 'ui', select: 'showGrid' },
      props: { testId: 'editor-dot-grid' }
    })
  })
})
