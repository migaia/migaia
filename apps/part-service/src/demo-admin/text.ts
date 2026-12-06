/**
 * Codes, messages and fixed values of the Demo back office API. The Demo product admin matches the
 * codes, so they stay stable; the messages are English fallback text for a code it does not know.
 */

/** Path segments under which the service mounts the Demo back office API (`/demo/admin`). */
export const DEMO_ADMIN_MOUNT = ['demo', 'admin'] as const

/** Path segments of the order event stream below the mount (`/demo/admin/orders/events`). */
export const DEMO_ORDER_EVENTS = ['orders', 'events'] as const

/** Path segments of the ops notes WebSocket below the mount (`/demo/admin/ops/notes`). */
export const DEMO_OPS_NOTES = ['ops', 'notes'] as const

/** Fixed values of the ops notes WebSocket. */
export const DemoNotes = {
  /** Longest note text after trimming, in UTF-16 code units. */
  maxLength: 500,
  /** Close code sent to every socket when the service stops ("going away"); clients reconnect. */
  goingAwayCode: 1001
} as const

/** Fixed sizes of the order event stream. */
export const DemoAdminStream = {
  /** Events kept for `Last-Event-ID` replay; older ones are not replayed. */
  replayCapacity: 200,
  /** Interval of the heartbeat comment, under the idle limits of proxies (often 30 s or more). */
  heartbeatMs: 15_000
} as const

/** `code` of an error body; each value is matched by the Demo product admin's error handling. */
export const DemoAdminCode = {
  /** The body is not valid JSON; the caller fixes the request. */
  badRequest: 'BAD_REQUEST',
  /** The path names an endpoint the method does not serve. */
  methodNotAllowed: 'METHOD_NOT_ALLOWED',
  /** No endpoint, product, category or order has that path or id. */
  notFound: 'NOT_FOUND',
  /** The order is under audit and keeps its status; the page shows the refusal. */
  orderLocked: 'ORDER_LOCKED',
  /** Another product already uses the SKU, or the saved matrix repeats one. */
  skuConflict: 'SKU_CONFLICT',
  /**
   * An ops note message is not `{ text }` with 1–500 characters after trimming; sent to its sender
   * only.
   */
  noteInvalid: 'NOTE_INVALID',
  /** A browser on an origin the Demo does not trust asked to open the ops notes WebSocket. */
  originForbidden: 'ORIGIN_FORBIDDEN'
} as const

export type DemoAdminCode = (typeof DemoAdminCode)[keyof typeof DemoAdminCode]

/** Fallback messages and defaults of the Demo back office API, read by `DemoAdminApi`. */
export const DemoAdminText = {
  /** Message of `ORIGIN_FORBIDDEN`. */
  originForbidden: 'Origin may not open the ops notes channel',
  /** Message of `METHOD_NOT_ALLOWED`. */
  methodNotAllowed: 'Method not allowed',
  /** Message of `BAD_REQUEST`. */
  badRequest: 'Request body is not valid JSON',
  /** Detail of `BAD_REQUEST` for a JSON body that is not an object. */
  bodyNotObject: 'the body is not a JSON object',
  /** Message of `NOT_FOUND` for an unknown path. */
  unknownEndpoint: (path: string): string => `Unknown admin API endpoint "${path}"`,
  /** Message of `NOT_FOUND` for an unknown product id. */
  productNotFound: (id: string): string => `Product "${id}" not found`,
  /** Message of `NOT_FOUND` for an unknown category id. */
  categoryNotFound: (id: string): string => `Category "${id}" not found`,
  /** Message of `NOT_FOUND` for an unknown order id. */
  orderNotFound: (id: string): string => `Order "${id}" not found`,
  /** Message of `SKU_CONFLICT` on create. */
  skuExists: (sku: string): string => `SKU "${sku}" already exists`,
  /** Message of `SKU_CONFLICT` on save. */
  skuDuplicate: (id: string): string => `Duplicate SKU detected while updating "${id}"`,
  /** Message of `ORDER_LOCKED`. */
  orderLocked: (id: string): string =>
    `Order "${id}" is locked by fulfillment audit and cannot be advanced`,
  /** Name of a category created without one. */
  newCategory: 'New Category',
  /** Name of a product created without one. */
  newProduct: (id: string): string => `Catalog Item ${id}`,
  /** Brand of a product created without one. */
  defaultBrand: 'Aurora',
  /** Category of a product created without one. */
  defaultCategory: 'audio',
  /** Image of a product created without one. */
  defaultImage: '/assets/products/new-item.webp',
  /** Header row of the product CSV export; one name per exported column, in order. */
  csvHeader:
    'id,sku,name,brand,categoryId,price,stock,status,promotion,gift,banned,listingTime,promoTime',
  /** File name the browser saves the product CSV export under. */
  csvDisposition: 'attachment; filename="products-export.csv"',
  /** Media type of the product CSV export. */
  csvType: 'text/csv; charset=utf-8',
  /** Media type of every JSON answer. */
  jsonType: 'application/json',
  /** Media type of the order event stream (server-sent events). */
  eventStreamType: 'text/event-stream',
  /** `Cache-Control` of the order event stream: a cache must never answer it. */
  noCache: 'no-cache',
  /** Heartbeat frame: an SSE comment, which clients ignore. */
  heartbeatFrame: ': ping\n\n',
  /** Frame of one `order` event with id `id` and JSON data `data` (one line). */
  orderEventFrame: (id: string, data: string): string =>
    `id: ${id}\nevent: order\ndata: ${data}\n\n`
} as const

/**
 * Every route of the Demo back office API, as the OpenAPI document lists it. `DemoAdminApi` routes
 * by the same paths; a route added there is added here.
 */
export const DEMO_ADMIN_ROUTES: readonly {
  readonly method: 'GET' | 'POST' | 'PUT'
  /** Path segments after the mount; `:id` is a record id. */
  readonly pattern: readonly string[]
  readonly summary: string
}[] = [
  { method: 'GET', pattern: ['products'], summary: 'List products, filtered and paged' },
  { method: 'POST', pattern: ['products'], summary: 'Create a product' },
  { method: 'GET', pattern: ['products', 'export.csv'], summary: 'Export products as CSV' },
  { method: 'GET', pattern: ['products', ':id'], summary: 'Read a product with its SKU matrix' },
  { method: 'PUT', pattern: ['products', ':id'], summary: 'Save a product' },
  { method: 'POST', pattern: ['products', ':id', 'image'], summary: 'Upload a product image' },
  { method: 'GET', pattern: ['categories'], summary: 'List categories as rows and as a tree' },
  { method: 'POST', pattern: ['categories'], summary: 'Create a category' },
  { method: 'PUT', pattern: ['categories'], summary: 'Save a category' },
  { method: 'GET', pattern: ['carriers'], summary: 'List shipping carriers' },
  { method: 'GET', pattern: ['dashboard'], summary: 'Read the dashboard series and live tick' },
  { method: 'GET', pattern: ['orders'], summary: 'List orders, filtered and paged' },
  { method: 'POST', pattern: ['orders', ':id', 'advance'], summary: 'Advance an order one status' },
  {
    method: 'GET',
    pattern: [...DEMO_ORDER_EVENTS],
    summary: 'Stream order events (server-sent events, Last-Event-ID replay)'
  },
  {
    method: 'GET',
    pattern: [...DEMO_OPS_NOTES],
    summary: 'Open the ops notes channel (WebSocket; send { text }, receive { id, text, at })'
  }
]
