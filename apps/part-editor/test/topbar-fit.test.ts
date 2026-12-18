/**
 * The top bar fits a 1024px window: the breadcrumb selects keep their width instead of shrinking
 * under the tool groups, the snap and canvas width groups appear only on wide windows, and what
 * still does not fit scrolls sideways instead of drawing over other controls.
 */
import { describe, expect, it } from 'vitest'
import { readComposed } from '../../part-console/test/composed-metadata.ts'

/** Editor page. */
const PAGE = JSON.parse(
  readComposed(new URL('../metadata/pages/editor.json', import.meta.url))
) as { root: INode }

/** Page node with its class and children. */
type INode = { id: string; className?: string; children?: INode[] }

/** Node `id` of the page tree. */
function find(node: INode, id: string): INode | undefined {
  if (node.id === id) return node
  for (const child of node.children ?? []) {
    /** Match in the child. */
    const hit = find(child, id)
    if (hit !== undefined) return hit
  }
  return undefined
}

describe('top bar', () => {
  it('keeps its controls apart on a narrow window', () => {
    expect(find(PAGE.root, 'toolbar')?.className).toContain('overflow-x-auto')
    expect(find(PAGE.root, 'bar-crumbs')?.className).toContain('shrink-0')
    expect(find(PAGE.root, 'bar-snap-group')?.className).toContain('hidden')
    expect(find(PAGE.root, 'bar-device-width-group')?.className).toContain('hidden')
  })
})
