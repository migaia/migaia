import { httpRequest, type IPageSnapshot, type IResourceOpContext } from '@migaia/part-runtime'
import { defineResource } from '@migaia/part-host'
import type { IMockProduct } from '../dev-mock/vite-mock-types.ts'

/** Active query filter & pagination parameters synchronized from `products-filter`. */
export type IProductsQueryParams = {
  readonly promotion?: string
  readonly gift?: string
  readonly minPrice?: string
  readonly maxPrice?: string
  readonly category?: string
  readonly listingTime?: string
  readonly promoTime?: string
  readonly stock?: string
  readonly banned?: string
  readonly search?: string
  readonly pageIndex?: number
  readonly pageSize?: number
}

/** Module-level query parameters read by `fetchProductsList` on each TanStack Query fetch. */
let activeProductsQuery: IProductsQueryParams = {
  pageIndex: 1,
  pageSize: 20
}

/**
 * Module-level product id fallback for `fetchProductDetail` when invoked outside browser URL
 * context.
 */
let activeProductDetailId = 'prod-1001'

/** Builds a query string for `GET /__api/admin/products` from `params`. */
export function buildProductsQueryString(params: IProductsQueryParams): string {
  /** Encoded URLSearchParams matching `framework/vite-mock-helpers.ts`. */
  const q = new URLSearchParams()
  q.set('page', String(params.pageIndex ?? 1))
  q.set('pageSize', String(params.pageSize ?? 20))
  if (params.search && params.search.trim().length > 0) q.set('q', params.search.trim())
  if (params.category && params.category !== 'all') q.set('category', params.category)
  if (params.promotion === 'true' || params.promotion === 'false')
    q.set('promotion', params.promotion)
  if (params.gift === 'true' || params.gift === 'false') q.set('gift', params.gift)
  if (params.banned === 'true' || params.banned === 'false') q.set('banned', params.banned)
  if (params.minPrice && params.minPrice.trim().length > 0)
    q.set('minPrice', params.minPrice.trim())
  if (params.maxPrice && params.maxPrice.trim().length > 0)
    q.set('maxPrice', params.maxPrice.trim())
  if (params.stock && params.stock !== 'all') q.set('stockStatus', params.stock)
  if (params.listingTime && params.listingTime !== 'all') q.set('listingFrom', params.listingTime)
  if (params.promoTime && params.promoTime !== 'all') q.set('promoFrom', params.promoTime)
  return q.toString()
}

/** Fetches the paginated, filtered product catalog from `GET /__api/admin/products`. */
export async function fetchProductsList(
  opCtx?: IResourceOpContext
): Promise<IPageSnapshot<IMockProduct>> {
  const qs = buildProductsQueryString(activeProductsQuery)
  const res = await httpRequest<IPageSnapshot<IMockProduct>>(`/__api/admin/products?${qs}`, {
    method: 'GET',
    signal: opCtx?.signal
  })
  return res.data
}

/** Resolves the active product id from the browser location pathname or fallback state. */
function resolveCurrentProductId(): string {
  if (typeof window !== 'undefined') {
    const match = /^\/products\/([^/?#]+)/.exec(window.location.pathname)
    if (match?.[1]) return decodeURIComponent(match[1])
  }
  return activeProductDetailId
}

/** Fetches one product detail record (with full SKU matrix) from `GET /__api/admin/products/:id`. */
export async function fetchProductDetail(opCtx?: IResourceOpContext): Promise<IMockProduct> {
  const id = resolveCurrentProductId()
  activeProductDetailId = id
  const res = await httpRequest<IMockProduct>(`/__api/admin/products/${encodeURIComponent(id)}`, {
    method: 'GET',
    signal: opCtx?.signal
  })
  return res.data
}

/** Updates active filter/page query parameters and triggers TanStack Query invalidation. */
export async function syncProductsQuery(
  args?: IProductsQueryParams
): Promise<IProductsQueryParams> {
  activeProductsQuery = { ...activeProductsQuery, ...args }
  return activeProductsQuery
}

/** Creates a new product via `POST /__api/admin/products`. */
export async function createProductOp(
  args?: Readonly<Record<string, unknown>>,
  opCtx?: IResourceOpContext
): Promise<IMockProduct> {
  const res = await httpRequest<IMockProduct>('/__api/admin/products', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(args ?? {}),
    signal: opCtx?.signal
  })
  return res.data
}

/** Saves an edited product and its SKU matrix via `PUT /__api/admin/products/:id`. */
export async function saveProductOp(
  args?: Readonly<Record<string, unknown>>,
  opCtx?: IResourceOpContext
): Promise<IMockProduct> {
  const id =
    typeof args?.id === 'string' && args.id.length > 0 ? args.id : resolveCurrentProductId()
  activeProductDetailId = id
  const res = await httpRequest<IMockProduct>(`/__api/admin/products/${encodeURIComponent(id)}`, {
    method: 'PUT',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(args ?? {}),
    signal: opCtx?.signal
  })
  return res.data
}

/**
 * TanStack Query products resource (`emit: 'tanstack'`) with pagination metadata and `'products'`
 * tag invalidation.
 */
export default defineResource({
  emit: 'tanstack',
  paginate: {
    defaultSize: 20,
    resetPageOn: [
      'products-filter.category',
      'products-filter.promotion',
      'products-filter.banned',
      'products-filter.stock'
    ]
  },
  operations: {
    list: 'fetchProductsList',
    detail: 'fetchProductDetail',
    create: 'createProductOp',
    save: 'saveProductOp',
    setQuery: 'syncProductsQuery'
  },
  io: {
    list: { input: 'list-query', output: 'list-response' },
    detail: { input: 'list-query', output: 'list-response' },
    create: { input: 'product-action-input', output: 'action-result' },
    save: { input: 'product-action-input', output: 'action-result' },
    setQuery: { input: 'list-query', output: 'list-response' }
  },
  reads: ['list', 'detail'],
  tags: {
    list: ['products'],
    detail: ['products']
  },
  invalidates: {
    create: ['list'],
    save: ['list', 'detail'],
    setQuery: ['list']
  },
  invalidatesTags: {
    create: ['products'],
    save: ['products'],
    setQuery: ['products']
  }
})
