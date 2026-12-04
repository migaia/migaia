/**
 * The SKU warehouse cell composes one option part per warehouse in metadata instead of handing the
 * cell an options array.
 */
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'

/** Page node shape this test reads. */
type IPageNode = {
  readonly id: string
  readonly part: string
  readonly props?: Readonly<Record<string, unknown>>
  readonly children?: readonly IPageNode[]
}

/** Product detail page root. */
const root = (
  JSON.parse(
    readFileSync(resolve(import.meta.dirname, '../pages/product-detail.json'), 'utf8')
  ) as {
    readonly root: IPageNode
  }
).root

/** Depth-first search for node `id` under `node`. */
function findNode(node: IPageNode, id: string): IPageNode | undefined {
  if (node.id === id) return node
  for (const child of node.children ?? []) {
    /** Match inside this child. */
    const found = findNode(child, id)
    if (found !== undefined) return found
  }
  return undefined
}

describe('sku warehouse cell', () => {
  it('composes one option part per warehouse', () => {
    /** Warehouse cell node. */
    const cell = findNode(root, 'sku-warehouse')
    expect(cell?.part).toBe('shadcn:cell-select')
    expect(cell?.props?.options).toBeUndefined()
    expect((cell?.children ?? []).map((child) => [child.part, child.props?.value])).toEqual([
      ['shadcn:cell-select-option', 'Shenzhen'],
      ['shadcn:cell-select-option', 'Shanghai'],
      ['shadcn:cell-select-option', 'Frankfurt'],
      ['shadcn:cell-select-option', 'Dallas'],
      ['shadcn:cell-select-option', 'Tokyo']
    ])
  })
})
