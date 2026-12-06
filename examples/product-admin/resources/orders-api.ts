import {
  httpRequest,
  type IPageSnapshot,
  type IResourceOpContext,
  type IStreamEvent,
  type IStreamRequest
} from '@migaia/part-runtime'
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

/** Data of one `order` event: the order that advanced and its new status. */
export type IOrderEventPayload = {
  readonly id: string
  readonly orderNumber: string
  readonly status: string
  readonly at: string
}

/** One row of the dashboard order feed: the event id and the order fields it shows. */
export type IOrderFeedItem = {
  readonly eventId: string
  readonly orderId: string
  readonly orderNumber: string
  readonly status: string
  readonly at: string
}

/** Rows the dashboard order feed keeps, newest first. */
const ORDER_FEED_LIMIT = 50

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

/** Opens the order event stream `GET /orders/events` (server-sent events). */
export function openOrderEvents(): IStreamRequest {
  return { url: `${ADMIN_API}/orders/events`, options: {} }
}

/**
 * Folds one order event into the dashboard feed: the newest row first, at most `ORDER_FEED_LIMIT`
 * rows. Each event copies at most that fixed number of rows.
 */
export function foldOrderFeed(
  prev: readonly IOrderFeedItem[] | undefined,
  event: IStreamEvent<IOrderEventPayload>
): readonly IOrderFeedItem[] {
  /** Row of this event. */
  const row: IOrderFeedItem = {
    eventId: event.id ?? '',
    orderId: event.data.id,
    orderNumber: event.data.orderNumber,
    status: event.data.status,
    at: event.data.at
  }
  return [row, ...(prev ?? []).slice(0, ORDER_FEED_LIMIT - 1)]
}

/**
 * Zero-dependency `query-mini` resource (`emit: 'query-mini'`) serving Orders list and status
 * advance.
 */
export default defineResource({
  operations: {
    list: 'fetchOrdersList',
    advance: 'advanceOrderOp',
    setQuery: 'syncOrdersQuery',
    events: 'openOrderEvents'
  },
  io: {
    list: { input: 'list-query', output: 'list-response' },
    advance: { input: 'order-action-input', output: 'action-result' },
    setQuery: { input: 'list-query', output: 'list-response' },
    events: { output: 'order-event' }
  },
  reads: ['list'],
  streams: {
    // Every advanced order reloads the list, so an open orders page follows other operators.
    events: {
      payload: 'IOrderEventPayload',
      fold: 'foldOrderFeed',
      events: ['order'],
      invalidatesTags: ['orders']
    }
  },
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
