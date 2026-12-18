/**
 * The editor's left and right rails are composed in `pages/editor.json` from shadcn parts: each
 * rail is an `aside` stack. The left rail splits the outline and the palette with a vertical
 * `shadcn:resizable` whose start panel opens at 38% and stays between 20% and 75%; the outline pane
 * scrolls on its own above the handle. The right rail scrolls its panels in a scroll area.
 */
import { describe, expect, it } from 'vitest'
import { readComposed } from '../../part-console/test/composed-metadata.ts'

/** Loose metadata node shape read from page JSON. */
type IPageNode = {
  readonly id?: string
  readonly part?: string
  readonly props?: Readonly<Record<string, unknown>>
  readonly aria?: Readonly<Record<string, unknown>>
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

describe('editor rails composition', () => {
  it('splits the left rail into the outline and the palette with a vertical resizable', () => {
    /** Left rail node. */
    const rail = findNode(EDITOR_PAGE, 'left-rail')
    expect(rail).toMatchObject({ part: 'shadcn:stack', props: { element: 'aside' } })
    expect(findNode(rail, 'left-rail-split')).toMatchObject({
      part: 'shadcn:resizable',
      props: { direction: 'vertical', defaultSize: 38, minSize: 20, maxSize: 75 }
    })
    /** Outline pane. */
    const outline = findNode(rail, 'left-rail-outline')
    expect(outline?.props).toMatchObject({ testId: 'outline-scroll-pane' })
    expect(findNode(outline, 'outline-section')).toBeDefined()
    expect(findNode(rail, 'left-rail-handle')).toMatchObject({
      part: 'shadcn:resizable-handle',
      props: { testId: 'left-pane-resizer' },
      aria: { label: { $t: 'studio:resizeOutlineAria' } }
    })
    expect(findNode(findNode(rail, 'left-rail-palette'), 'left-palette-pane')).toBeDefined()
  })

  it('scrolls the right rail panels in a scroll area', () => {
    /** Right rail node. */
    const rail = findNode(EDITOR_PAGE, 'right-rail')
    expect(rail).toMatchObject({ part: 'shadcn:stack', props: { element: 'aside' } })
    /** Scroll area of the rail. */
    const scroll = findNode(rail, 'right-rail-scroll')
    expect(scroll?.part).toBe('shadcn:scroll-area')
    expect(findNode(scroll, 'right-tabs')).toBeDefined()
    expect(findNode(scroll, 'graph-panel')).toBeDefined()
  })
})
