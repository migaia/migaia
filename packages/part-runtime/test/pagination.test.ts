import { describe, expect, it, vi } from 'vitest'
import { PaginationController, ResourceRead, Store, type IPageSnapshot } from '../src/index.ts'

/** Builds deterministic page item labels for a 1-based page index without nested callbacks. */
function buildPageItems(index: number): string[] {
  /** Collected labels for this page. */
  const items: string[] = []
  for (let i = 0; i < 5; i += 1) items.push(`p-${index}-${i}`)
  return items
}

describe('Pagination controller and resource integration', () => {
  it('refetches with the new page index on navigation and updates snapshot total accurately', async () => {
    /** Observed page requests received by the resource loader. */
    const requestedPages: Array<{ readonly index: number; readonly size: number }> = []
    /** Pagination controller starting at page 1, size 10. */
    const pagination = new PaginationController({ defaultSize: 10 })
    /** Paginated resource read returning slices from a 35-item catalog. */
    const read = new ResourceRead<IPageSnapshot<string>>(
      'products.list',
      async (ctx) => {
        const index = ctx.page?.index ?? 1
        const size = ctx.page?.size ?? 10
        requestedPages.push({ index, size })
        return { items: buildPageItems(index), page: { index, size, total: 35 } }
      },
      pagination
    )

    /** Active subscription starting initial read. */
    const off = read.subscribe(() => {})
    try {
      read.ensure()
      await vi.waitFor(() => expect(read.get().status).toBe('ready'))
      expect(read.get().page).toEqual({ index: 1, size: 10, total: 35 })
      expect(read.get().data?.items[0]).toBe('p-1-0')

      // Flip to page 3 -> resource refetches with page 3 and preserves total 35.
      read.setPage(3)
      await vi.waitFor(() => expect(read.get().data?.items[0]).toBe('p-3-0'))
      expect(read.get().page).toEqual({ index: 3, size: 10, total: 35 })

      // Changing page size resets page index back to 1 and refetches.
      read.setPageSize(20)
      await vi.waitFor(() => expect(read.get().page?.size).toBe(20))
      expect(read.get().page).toEqual({ index: 1, size: 20, total: 35 })
      expect(requestedPages).toEqual([
        { index: 1, size: 10 },
        { index: 3, size: 10 },
        { index: 1, size: 20 }
      ])
    } finally {
      off()
      pagination.dispose()
    }
  })

  it('resets page index to 1 and refetches when a watched filter field changes', async () => {
    /** Filter store whose `category` and `query` fields trigger page resets. */
    const filters = new Store({ category: 'all', query: '', sortOrder: 'asc' })
    /** Pagination controller wired to reset on `filters.category` and `filters.query`. */
    const pagination = new PaginationController({ defaultSize: 10 })
    /** Unsubscribe handle for reset watchers. */
    const detachWatchers = pagination.bindResetWatchers([
      { getValue: () => filters.get().category, subscribe: filters.subscribe },
      { getValue: () => filters.get().query, subscribe: filters.subscribe }
    ])
    /** Recorded `(page, category, query)` tuples loaded by the resource. */
    const loads: Array<{
      readonly page: number
      readonly category: string
      readonly query: string
    }> = []
    /** Paginated resource reading filter state and page index. */
    const read = new ResourceRead<IPageSnapshot<string>>(
      'catalog.search',
      async (ctx) => {
        const page = ctx.page?.index ?? 1
        const { category, query } = filters.get()
        loads.push({ page, category, query })
        return {
          items: [`${category}:${query}:p${page}`],
          page: { index: page, size: 10, total: category === 'books' ? 12 : 40 }
        }
      },
      pagination
    )

    /** Active subscription. */
    const off = read.subscribe(() => {})
    try {
      read.ensure()
      await vi.waitFor(() => expect(read.get().status).toBe('ready'))

      // Advance to page 4.
      read.setPage(4)
      await vi.waitFor(() => expect(read.get().page?.index).toBe(4))
      expect(read.get().data?.items).toEqual(['all::p4'])

      // Mutating an unwatched field (`sortOrder`) does NOT reset page index.
      filters.setField('sortOrder', 'desc')
      expect(pagination.index).toBe(4)

      // Mutating watched `category` resets page index back to 1 and triggers reload.
      filters.setField('category', 'books')
      await vi.waitFor(() => expect(read.get().data?.items).toEqual(['books::p1']))
      expect(read.get().page).toEqual({ index: 1, size: 10, total: 12 })
      expect(loads[loads.length - 1]).toEqual({ page: 1, category: 'books', query: '' })
    } finally {
      off()
      detachWatchers()
      pagination.dispose()
    }
  })
})
