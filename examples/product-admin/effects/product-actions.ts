import { downloadFeature } from '@migaia/part-plugin-dom'
import { defineEffect } from '@migaia/part-host'
import type { IProjectEffectContext } from '../.generated/project-types.d.ts'
import type { IProductsFilterState } from '../stores/products-filter.ts'
import { ADMIN_API } from '../helpers/admin-api.ts'

/** Action detail accepted by `product-actions`. */
type IProductActionDetail = {
  readonly op?: string
  readonly field?: string
  readonly value?: unknown
  readonly pageIndex?: number
  readonly pageSize?: number
  readonly engine?: 'rhf' | 'builtin'
  readonly id?: string
  readonly action?: string
  readonly payload?: Readonly<Record<string, unknown>>
}

/** Filter fields that trigger an automatic reset back to `pageIndex = 1`. */
const PAGE_RESET_FIELDS = new Set([
  'category',
  'promotion',
  'gift',
  'banned',
  'stock',
  'minPrice',
  'maxPrice',
  'listingTime',
  'promoTime',
  'search'
])

/** Default cleared filter state preserving dialog fields during reset. */
const CLEARED_FILTERS: Omit<IProductsFilterState, 'dialogEngine' | 'dialogOpen'> = {
  promotion: 'all',
  gift: 'all',
  minPrice: '',
  maxPrice: '',
  category: 'all',
  listingTime: 'all',
  promoTime: 'all',
  stock: 'all',
  banned: 'all',
  search: '',
  pageIndex: 1,
  pageSize: 20,
  exportProgress: 0,
  exportStatus: 'idle'
}

/** Encodes active product filters into a query string for CSV export. */
function buildExportQuery(filters: IProductsFilterState): string {
  const q = new URLSearchParams()
  if (filters.search.trim().length > 0) q.set('q', filters.search.trim())
  if (filters.category !== 'all') q.set('category', filters.category)
  if (filters.promotion === 'true' || filters.promotion === 'false')
    q.set('promotion', filters.promotion)
  if (filters.gift === 'true' || filters.gift === 'false') q.set('gift', filters.gift)
  if (filters.banned === 'true' || filters.banned === 'false') q.set('banned', filters.banned)
  if (filters.minPrice.trim().length > 0) q.set('minPrice', filters.minPrice.trim())
  if (filters.maxPrice.trim().length > 0) q.set('maxPrice', filters.maxPrice.trim())
  if (filters.stock !== 'all') q.set('stockStatus', filters.stock)
  if (filters.listingTime !== 'all') q.set('listingFrom', filters.listingTime)
  if (filters.promoTime !== 'all') q.set('promoFrom', filters.promoTime)
  return q.toString()
}

/**
 * Handles product filters, pagination and the CSV export download; the new-product dialog is
 * `product-dialog-actions` and the bulk tray is `product-tray-actions`.
 */
export async function runProductAction(
  ctx: IProjectEffectContext<'product-actions'>
): Promise<unknown> {
  const detail = (
    ctx.detail && typeof ctx.detail === 'object' ? ctx.detail : {}
  ) as IProductActionDetail
  const op = typeof detail.op === 'string' ? detail.op : 'setFilter'
  const filters = ctx.stores['products-filter'].get() as IProductsFilterState

  if (op === 'setFilter' && typeof detail.field === 'string') {
    const resetPage = PAGE_RESET_FIELDS.has(detail.field)
    const next: IProductsFilterState = {
      ...filters,
      [detail.field]: String(detail.value ?? ''),
      ...(resetPage ? { pageIndex: 1 } : {})
    }
    ctx.stores['products-filter'].set(next)
    await ctx.resources['products-api'].setQuery(next)
    return { ok: true, pageIndex: next.pageIndex }
  }

  if (op === 'resetFilters') {
    const next: IProductsFilterState = {
      ...CLEARED_FILTERS,
      dialogEngine: filters.dialogEngine,
      dialogOpen: filters.dialogOpen
    }
    ctx.stores['products-filter'].set(next)
    await ctx.resources['products-api'].setQuery(next)
    return { ok: true }
  }

  if (op === 'setPage') {
    const raw = typeof detail.pageIndex === 'number' ? detail.pageIndex : Number(detail.value ?? 1)
    const pageIndex = Number.isFinite(raw) ? Math.max(1, Math.floor(raw)) : 1
    const next: IProductsFilterState = { ...filters, pageIndex }
    ctx.stores['products-filter'].set(next)
    await ctx.resources['products-api'].setQuery(next)
    return { ok: true, pageIndex }
  }

  if (op === 'setPageSize') {
    const raw = typeof detail.pageSize === 'number' ? detail.pageSize : Number(detail.value ?? 20)
    const pageSize = Number.isFinite(raw) ? Math.max(5, Math.min(100, Math.floor(raw))) : 20
    const next: IProductsFilterState = { ...filters, pageSize, pageIndex: 1 }
    ctx.stores['products-filter'].set(next)
    await ctx.resources['products-api'].setQuery(next)
    return { ok: true, pageSize }
  }

  if (op === 'exportCsv') {
    ctx.stores['products-filter'].set({ ...filters, exportProgress: 10, exportStatus: 'exporting' })
    const qs = buildExportQuery(filters)
    const res = await downloadFeature.start({
      url: `${ADMIN_API}/products/export.csv${qs.length > 0 ? `?${qs}` : ''}`,
      filename: 'acme-products-export.csv',
      mimeType: 'text/csv;charset=utf-8',
      onProgress: (p) => {
        const pct = typeof p.percent === 'number' ? p.percent : 100
        ctx.stores['products-filter'].setField?.('exportProgress', pct)
      }
    })
    ctx.stores['products-filter'].set({
      ...(ctx.stores['products-filter'].get() as IProductsFilterState),
      exportProgress: 100,
      exportStatus: `exported (${res.bytes} B)`
    })
    return res
  }

  return { ok: true, op }
}

/** Products list effect coordinating filters, pagination and the CSV export. */
export default defineEffect({
  run: 'runProductAction',
  input: 'product-action-input',
  result: 'action-result',
  reads: ['products-filter'],
  writes: ['products-filter'],
  resources: ['products-api']
})
