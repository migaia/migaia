import { httpRequest, type IPageSnapshot, type IResourceOpContext } from '@migaia/part-runtime'
import { defineResource } from '@migaia/part-host'
import type { IMockOrder } from '../dev-mock/vite-mock-types.ts'
import { ADMIN_API } from '../helpers/admin-api.ts'

/** Active query filter & pagination options for `GET /orders`. */
export type IOrdersQueryParams = {
  readonly status?: string
  readonly search?: string
  readonly pageIndex?: number
  readonly pageSize?: number
}

/** Module-level query parameters read by `fetchOrdersList`. */
let activeOrdersQuery: IOrdersQueryParams = {
  status: 'all',
  search: '',
  pageIndex: 1,
  pageSize: 15
}

/** Fetches fulfillment orders from `GET /orders`. */
export async function fetchOrdersList(
  opCtx?: IResourceOpContext
): Promise<IPageSnapshot<IMockOrder>> {
  const q = new URLSearchParams()
  q.set('page', String(activeOrdersQuery.pageIndex ?? 1))
  q.set('pageSize', String(activeOrdersQuery.pageSize ?? 60))
  if (activeOrdersQuery.status && activeOrdersQuery.status !== 'all')
    q.set('status', activeOrdersQuery.status)
  if (activeOrdersQuery.search && activeOrdersQuery.search.trim().length > 0)
    q.set('q', activeOrdersQuery.search.trim())
  const res = await httpRequest<IPageSnapshot<IMockOrder>>(`${ADMIN_API}/orders?${q.toString()}`, {
    method: 'GET',
    signal: opCtx?.signal
  })
  return res.data
}

/** Updates active orders query params and invalidates `orders` tag. */
export async function syncOrdersQuery(args?: IOrdersQueryParams): Promise<IOrdersQueryParams> {
  activeOrdersQuery = { ...activeOrdersQuery, ...args }
  return activeOrdersQuery
}

/** Advances one order's fulfillment status via `POST /orders/:id/advance`. */
export async function advanceOrderOp(
  args?: { readonly id?: string },
  opCtx?: IResourceOpContext
): Promise<{ readonly ok: boolean; readonly order: IMockOrder }> {
  const id = typeof args?.id === 'string' && args.id.length > 0 ? args.id : 'ord-1001'
  const res = await httpRequest<{ readonly ok: boolean; readonly order: IMockOrder }>(
    `${ADMIN_API}/orders/${encodeURIComponent(id)}/advance`,
    {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ id }),
      signal: opCtx?.signal
    }
  )
  return res.data
}

/**
 * Zero-dependency `query-mini` resource (`emit: 'query-mini'`) serving Orders list and status
 * advance.
 */
export default defineResource({
  operations: {
    list: 'fetchOrdersList',
    advance: 'advanceOrderOp',
    setQuery: 'syncOrdersQuery'
  },
  io: {
    list: { input: 'list-query', output: 'list-response' },
    advance: { input: 'order-action-input', output: 'action-result' },
    setQuery: { input: 'list-query', output: 'list-response' }
  },
  reads: ['list'],
  tags: {
    list: ['orders']
  },
  invalidates: {
    advance: ['list'],
    setQuery: ['list']
  },
  invalidatesTags: {
    advance: ['orders'],
    setQuery: ['orders']
  }
})
