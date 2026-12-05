/**
 * The products table's SKU copy button explains itself through a composed tooltip: the button sits
 * in a `shadcn:tooltip-trigger` and the hint is a `shadcn:tooltip-content`, not a button prop.
 */
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'
import { scanProject, type IPageNode } from '@migaia/part-host'

/** Product admin example root. */
const PRODUCT_ADMIN_DIR = resolve(import.meta.dirname, '..')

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

describe('products SKU copy button', () => {
  it('wraps the copy button in a tooltip trigger beside its hint', async () => {
    /** Scanned example project. */
    const project = await scanProject(PRODUCT_ADMIN_DIR)
    /** Products page. */
    const page = project.pages.find((entry) => entry.id === 'products')
    expect(page).toBeDefined()
    if (page === undefined) return
    /** Tooltip around the copy button. */
    const tooltip = findNode(page.root, 'product-sku-copy-tip')
    expect(tooltip?.part).toBe('shadcn:tooltip')
    expect((tooltip?.children ?? []).map((child) => child.part)).toEqual([
      'shadcn:tooltip-trigger',
      'shadcn:tooltip-content'
    ])
    /** Copy button inside the trigger. */
    const button = tooltip?.children?.[0]?.children?.[0]
    expect(button?.id).toBe('product-sku-copy')
    expect(button?.part).toBe('shadcn:button')
    expect(button?.props?.tooltip).toBeUndefined()
    expect(tooltip?.children?.[1]?.props?.text).toEqual({ $t: 'products:productSkuCopyHint' })
  })
})
