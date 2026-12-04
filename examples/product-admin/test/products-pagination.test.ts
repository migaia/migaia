/**
 * The products pagination bar is composed in metadata: a page-window derive turns the filter's page
 * and the list's row total into page items, and the bar lists one item part per entry. The graph
 * records that the bar reads the list total through the derive's param.
 */
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'
import { buildGraph, scanProject, type IPageNode } from '@migaia/part-host'
import { computeProductsPageWindow } from '../derives/products-page-window.ts'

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

describe('products pagination bar', () => {
  it('lists page items over the page window and reads the list total through the derive', async () => {
    /** Scanned example project. */
    const project = await scanProject(PRODUCT_ADMIN_DIR)
    /** Products page. */
    const page = project.pages.find((entry) => entry.id === 'products')
    expect(page).toBeDefined()
    if (page === undefined) return
    /** Pagination bar node. */
    const bar = findNode(page.root, 'products-pagination-bar')
    expect(bar?.part).toBe('shadcn:pagination')
    expect(Object.keys(bar?.bind ?? {})).toEqual(['page'])
    expect((bar?.children ?? []).map((child) => child.part)).toEqual([
      'shadcn:pagination-previous',
      'shadcn:pagination-content',
      'shadcn:pagination-next'
    ])
    /** Template node holding one entry per page item. */
    const list = bar?.children?.[1]
    expect(list?.template?.rows).toMatchObject({
      derive: 'products-page-window',
      select: 'items'
    })
    expect((list?.children ?? []).map((child) => child.part)).toEqual([
      'shadcn:pagination-link',
      'shadcn:pagination-ellipsis'
    ])
    /** Reads edges from the bar's page list. */
    const reads = buildGraph(project).edges.filter(
      (edge) => edge.from === 'node:products/products-pagination-items' && edge.type === 'reads'
    )
    expect(reads.map((edge) => edge.to).sort()).toEqual([
      'derive:products-page-window',
      'resource:products-api'
    ])
  })

  it('computes the page window from the filter page, page size and list total', () => {
    /** Window for page 2 of 45 rows, 10 per page. */
    const window = computeProductsPageWindow(
      { 'products-filter': { pageIndex: 2, pageSize: 10 } },
      { total: 45 }
    )
    expect(window.items.map((item) => item.page)).toEqual([1, 2, 3, 4, 5])
    expect([window.previous, window.next, window.atFirst, window.atLast]).toEqual([
      1,
      3,
      false,
      false
    ])
    /** Window before the list total has loaded. */
    const loading = computeProductsPageWindow(
      { 'products-filter': { pageIndex: 1, pageSize: 10 } },
      {}
    )
    expect(loading.pageCount).toBe(1)
  })
})
