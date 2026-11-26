import { downloadFeature } from '@migaia/part-plugin-dom'
import { defineEffect } from '@migaia/part-host'
import type { IProjectEffectContext } from '../.generated/project-types.d.ts'
import type { IAdminUiState } from '../stores/admin-ui.ts'
import type { IBulkTrayState } from '../stores/bulk-tray.ts'
import type { IDialogState } from '../stores/dialog-state.ts'
import type { IProductsFilterState } from '../stores/products-filter.ts'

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

/** Returns a copy of `selected` with `id` toggled; one O(n) copy per click. */
function toggleSelected(
  selected: Readonly<Record<string, true>>,
  id: string
): Readonly<Record<string, true>> {
  /** Next selection record. */
  const next: Record<string, true> = { ...selected }
  if (next[id] === true) delete next[id]
  else next[id] = true
  return next
}

/**
 * Handles catalog filters, pagination, CSV export download, dialog engine switching, product
 * creation, and bulk tray selection.
 */
export async function runProductAction(
  ctx: IProjectEffectContext<'product-actions'>
): Promise<unknown> {
  const detail = (
    ctx.detail && typeof ctx.detail === 'object' ? ctx.detail : {}
  ) as IProductActionDetail
  const op = typeof detail.op === 'string' ? detail.op : 'setFilter'
  const filters = ctx.stores['products-filter'].get() as IProductsFilterState
  const tray = ctx.stores['bulk-tray'].get() as IBulkTrayState
  const dlg = ctx.stores['dialog-state'].get() as IDialogState
  const ui = ctx.stores['admin-ui'].get() as IAdminUiState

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
      url: `/__api/admin/products/export.csv${qs.length > 0 ? `?${qs}` : ''}`,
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

  if (op === 'openDialog') {
    const engine: 'rhf' | 'builtin' = detail.engine === 'builtin' ? 'builtin' : 'rhf'
    ctx.stores['dialog-state'].set({ ...dlg, open: true, engine })
    ctx.stores['products-filter'].set({ ...filters, dialogOpen: true, dialogEngine: engine })
    return { ok: true, engine }
  }

  if (op === 'closeDialog') {
    ctx.stores['dialog-state'].set({ ...dlg, open: false })
    ctx.stores['products-filter'].set({ ...filters, dialogOpen: false })
    return { ok: true }
  }

  if (op === 'createProduct') {
    const payload = detail.payload ?? {}
    const created = (await ctx.resources['products-api'].create(payload)) as {
      readonly id?: string
      readonly sku?: string
      readonly name?: string
    }
    const label = `${created?.name ?? String(payload.name ?? 'Product')} (${created?.sku ?? String(payload.sku ?? '')})`
    ctx.stores['dialog-state'].set({ ...dlg, open: false, lastSubmitted: label })
    ctx.stores['products-filter'].set({ ...filters, dialogOpen: false })
    ctx.stores['admin-ui'].set({ ...ui, newProductResult: label })
    return created
  }

  if (op === 'toggleSelect' && typeof detail.id === 'string') {
    const selected = toggleSelected(tray.selected, detail.id)
    /** Selected product count after the toggle. */
    const count = tray.count + (selected[detail.id] === true ? 1 : -1)
    ctx.stores['bulk-tray'].set({ ...tray, selected, count })
    return { ok: true, count }
  }

  if (op === 'clearSelection') {
    ctx.stores['bulk-tray'].set({ ...tray, selected: {}, count: 0, lastBulkAction: 'cleared' })
    return { ok: true }
  }

  if (op === 'bulkAction') {
    const actionName = typeof detail.action === 'string' ? detail.action : 'promote'
    const summary = `${actionName} applied to ${tray.count} products`
    ctx.stores['bulk-tray'].set({ selected: {}, count: 0, lastBulkAction: summary })
    return { ok: true, summary }
  }

  return { ok: true, op }
}

/**
 * Products catalog actions effect coordinating filters, pagination, CSV export, dialog state, and
 * Zustand bulk tray.
 */
export default defineEffect({
  run: 'runProductAction',
  input: 'product-action-input',
  result: 'action-result',
  reads: ['products-filter', 'bulk-tray', 'dialog-state', 'admin-ui'],
  writes: ['products-filter', 'bulk-tray', 'dialog-state', 'admin-ui'],
  resources: ['products-api']
})
