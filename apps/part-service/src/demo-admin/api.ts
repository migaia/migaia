/**
 * The Demo back office API: the HTTP backend the Demo product admin reads its products, categories,
 * orders, carriers and dashboard from. It holds its sample data in memory; writes last until the
 * service stops.
 */
import {
  buildCategoryTree,
  filterMockProducts,
  hasDuplicateSkuCode,
  parseNumParam,
  productsCsv
} from './query.ts'
import { OrderEventFeed } from './events.ts'
import { OpsNoteHub } from './notes.ts'
import { createMockAdminDataset } from './seed.ts'
import { DemoAdminCode, DemoAdminText } from './text.ts'
import type {
  IMockAdminDataset,
  IMockCategory,
  IMockOrder,
  IMockProduct,
  IMockSku
} from './types.ts'

/** A decoded JSON object body. */
type IBody = Readonly<Record<string, unknown>>

/** Status that follows each order status when an order advances; `delivered` is final. */
const ORDER_NEXT_STATUS: Readonly<Record<IMockOrder['status'], IMockOrder['status']>> = {
  pending: 'paid',
  paid: 'packed',
  packed: 'shipped',
  shipped: 'delivered',
  delivered: 'delivered'
}

/** JSON answer with `status`. */
function json(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': DemoAdminText.jsonType }
  })
}

/** Error answer `{ code, message }` with `status`. */
function refuse(status: number, code: DemoAdminCode, message: string): Response {
  return json(status, { code, message })
}

/** `405 METHOD_NOT_ALLOWED`. */
function methodNotAllowed(): Response {
  return refuse(405, DemoAdminCode.methodNotAllowed, DemoAdminText.methodNotAllowed)
}

/** `value` when it is a non-empty string, else `fallback`. */
function textOr(value: unknown, fallback: string): string {
  return typeof value === 'string' && value.length > 0 ? value : fallback
}

/** `value` when it is a number, else the number its text spells, else `fallback`. */
function numberOr(value: unknown, fallback: number): number {
  return typeof value === 'number' ? value : Number(value ?? fallback)
}

/** One page of `rows`, from the `page` and `pageSize` parameters (size capped at `maxSize`). */
function pageOf<T>(
  rows: readonly T[],
  params: URLSearchParams,
  defaultSize: number,
  maxSize: number
): {
  readonly items: T[]
  readonly page: { readonly index: number; readonly size: number; readonly total: number }
} {
  /** 1-based page number. */
  const index = Math.max(1, Math.trunc(parseNumParam(params.get('page')) ?? 1))
  /** Rows per page. */
  const size = Math.max(
    1,
    Math.min(maxSize, Math.trunc(parseNumParam(params.get('pageSize')) ?? defaultSize))
  )
  /** Offset of the first row. */
  const start = (index - 1) * size
  return { items: rows.slice(start, start + size), page: { index, size, total: rows.length } }
}

/**
 * JSON object body of a write. A body that is valid JSON but not an object (null, an array, a
 * scalar) throws `SyntaxError` like broken JSON, so `DemoAdminApi.handle` answers `BAD_REQUEST`.
 */
async function bodyOf(request: Request): Promise<IBody> {
  /** Parsed body. */
  const body: unknown = await request.json()
  if (body === null || typeof body !== 'object' || Array.isArray(body))
    throw new SyntaxError(DemoAdminText.bodyNotObject)
  return body as IBody
}

/** A product built from a create body; missing fields take the sample defaults. */
function createdProduct(
  body: IBody,
  id: string,
  sku: string,
  category: IMockCategory | undefined
): IMockProduct {
  /** Category id. */
  const categoryId = textOr(body.categoryId, DemoAdminText.defaultCategory)
  /** Creation time. */
  const now = new Date().toISOString()
  return {
    id,
    sku,
    name: textOr(body.name, DemoAdminText.newProduct(id)),
    brand: textOr(body.brand, DemoAdminText.defaultBrand),
    categoryId,
    parentCategoryId: category?.parentId ?? categoryId,
    price: numberOr(body.price, 99),
    cost: typeof body.cost === 'number' ? body.cost : 48,
    stock: numberOr(body.stock, 50),
    status: body.status === 'draft' || body.status === 'archived' ? body.status : 'active',
    promotion: body.promotion === true,
    gift: body.gift === true,
    banned: body.banned === true,
    listingTime: now,
    promoTime: body.promotion === true ? now : null,
    rating: 4.7,
    sales30d: 0,
    imageUrl: typeof body.imageUrl === 'string' ? body.imageUrl : DemoAdminText.defaultImage,
    attributes: (body.attributes as Record<string, string> | undefined) ?? {},
    variations: (body.variations as IMockProduct['variations'] | undefined) ?? [],
    skuCount: Array.isArray(body.skus) ? body.skus.length : 1,
    skus: (body.skus as IMockSku[] | undefined) ?? []
  }
}

/** `existing` with the fields a save body carries; other fields keep their value. */
function savedProduct(
  existing: IMockProduct,
  body: IBody,
  skus: readonly IMockSku[]
): IMockProduct {
  return {
    ...existing,
    ...(typeof body.name === 'string' ? { name: body.name } : {}),
    ...(typeof body.brand === 'string' ? { brand: body.brand } : {}),
    ...(typeof body.sku === 'string' ? { sku: body.sku } : {}),
    ...(typeof body.categoryId === 'string' ? { categoryId: body.categoryId } : {}),
    ...(typeof body.price === 'number' ? { price: body.price } : {}),
    ...(typeof body.stock === 'number' ? { stock: body.stock } : {}),
    ...(typeof body.promotion === 'boolean' ? { promotion: body.promotion } : {}),
    ...(typeof body.gift === 'boolean' ? { gift: body.gift } : {}),
    ...(typeof body.banned === 'boolean' ? { banned: body.banned } : {}),
    ...(body.status === 'active' || body.status === 'draft' || body.status === 'archived'
      ? { status: body.status }
      : {}),
    ...(body.attributes !== null && typeof body.attributes === 'object'
      ? { attributes: body.attributes as Record<string, string> }
      : {}),
    ...(Array.isArray(body.variations)
      ? { variations: body.variations as IMockProduct['variations'] }
      : {}),
    skus,
    skuCount: skus.length
  }
}

/** A category built from a create body. */
function createdCategory(body: IBody): IMockCategory {
  /** Name. */
  const name = textOr(body.name, DemoAdminText.newCategory)
  return {
    id: textOr(body.id, name.toLowerCase().replace(/[^a-z0-9]+/g, '-')),
    name,
    parentId: typeof body.parentId === 'string' && body.parentId.length > 0 ? body.parentId : null,
    attributes: Array.isArray(body.attributes) ? (body.attributes as string[]) : [],
    variations: Array.isArray(body.variations) ? (body.variations as string[]) : [],
    productIds: Array.isArray(body.productIds) ? [...(body.productIds as string[])] : []
  }
}

/** `existing` with the fields a save body carries. */
function savedCategory(existing: IMockCategory, body: IBody): IMockCategory {
  return {
    ...existing,
    ...(typeof body.name === 'string' ? { name: body.name } : {}),
    ...(body.parentId !== undefined
      ? { parentId: typeof body.parentId === 'string' ? body.parentId : null }
      : {}),
    ...(Array.isArray(body.attributes) ? { attributes: body.attributes as string[] } : {}),
    ...(Array.isArray(body.variations) ? { variations: body.variations as string[] } : {}),
    ...(Array.isArray(body.productIds) ? { productIds: [...(body.productIds as string[])] } : {})
  }
}

/** Whether `order` passes the `status`, `warehouse` and `q` filters. */
function orderMatches(order: IMockOrder, status: string, warehouse: string, q: string): boolean {
  if (status.length > 0 && status !== 'all' && order.status !== status) return false
  if (warehouse.length > 0 && warehouse !== 'all' && order.warehouse !== warehouse) return false
  return (
    q.length === 0 ||
    order.orderNumber.toLowerCase().includes(q) ||
    order.customerName.toLowerCase().includes(q) ||
    order.id.toLowerCase().includes(q)
  )
}

/** The Demo back office API over one in-memory dataset. */
export class DemoAdminApi {
  /** Sample dataset, built on the first request so a service nobody asks pays nothing. */
  #data: IMockAdminDataset | undefined
  /** Order events of this start, pushed when an order advances. */
  readonly #events = new OrderEventFeed()
  /** Open sockets of the ops notes channel; the server wires its WebSocket handlers here. */
  readonly notes = new OpsNoteHub()

  /**
   * Answers one request; `segments` are the decoded path segments after the mount. A body that is
   * not JSON is answered `400 BAD_REQUEST` with the parser's message; nothing is thrown.
   */
  async handle(request: Request, segments: readonly string[]): Promise<Response> {
    try {
      return await this.#route(request, segments)
    } catch (error) {
      if (!(error instanceof SyntaxError)) throw error
      return refuse(400, DemoAdminCode.badRequest, `${DemoAdminText.badRequest}: ${error.message}`)
    }
  }

  /**
   * Refusal of an ops notes upgrade from `origin`: `403 ORIGIN_FORBIDDEN` when a browser origin is
   * not in `origins`, undefined when the upgrade may go on. A request without `Origin` is not a
   * browser and is not limited, like the rest of the Demo API.
   */
  refuseNotes(origin: string | null, origins: readonly string[]): Response | undefined {
    if (origin === null || origins.includes(origin)) return undefined
    return refuse(403, DemoAdminCode.originForbidden, DemoAdminText.originForbidden)
  }

  /** Ends every open order event stream and notes socket, so a stopping server has none left. */
  close(): void {
    this.#events.close()
    this.notes.close()
  }

  /** The dataset, built once. */
  #dataset(): IMockAdminDataset {
    this.#data ??= createMockAdminDataset()
    return this.#data
  }

  /** Picks the endpoint of a path. */
  async #route(request: Request, segments: readonly string[]): Promise<Response> {
    /** Resource name, record id and action of the path. */
    const [head, id, action] = segments
    /** Number of path segments. */
    const depth = segments.length
    /** Query parameters. */
    const params = new URL(request.url).searchParams
    if (head === 'products' && depth === 1) return this.#products(request, params)
    if (head === 'products' && depth === 2 && id === 'export.csv') {
      return request.method === 'GET' ? this.#exportCsv(params) : methodNotAllowed()
    }
    if (head === 'products' && depth === 2) return this.#product(request, id as string)
    if (head === 'products' && depth === 3 && action === 'image') {
      return this.#productImage(request, id as string)
    }
    if (head === 'categories' && depth === 1) return this.#categories(request)
    if (head === 'carriers' && depth === 1) {
      return request.method === 'GET'
        ? json(200, { items: this.#dataset().carriers })
        : methodNotAllowed()
    }
    if (head === 'dashboard' && depth === 1) {
      return request.method === 'GET' ? this.#dashboard() : methodNotAllowed()
    }
    if (head === 'orders' && depth === 1) {
      return request.method === 'GET' ? this.#orders(params) : methodNotAllowed()
    }
    if (head === 'orders' && depth === 2 && id === 'events') {
      return request.method === 'GET' ? this.#events.open(request) : methodNotAllowed()
    }
    if (head === 'orders' && depth === 3 && action === 'advance') {
      return request.method === 'POST' ? this.#advanceOrder(id as string) : methodNotAllowed()
    }
    return refuse(
      404,
      DemoAdminCode.notFound,
      DemoAdminText.unknownEndpoint(`/${segments.join('/')}`)
    )
  }

  /** `GET /products` (filtered page without SKU matrices) and `POST /products` (create). */
  async #products(request: Request, params: URLSearchParams): Promise<Response> {
    /** Dataset. */
    const data = this.#dataset()
    if (request.method === 'GET') {
      /** Requested page of the filtered products. */
      const page = pageOf(filterMockProducts(data.products, params), params, 20, 200)
      return json(200, {
        items: page.items.map((product) => ({ ...product, skus: undefined })),
        page: page.page
      })
    }
    if (request.method !== 'POST') return methodNotAllowed()
    /** Create body. */
    const body = await bodyOf(request)
    /** SKU of the new product. */
    const sku = textOr(body.sku, `SKU-${Date.now()}`)
    if (body.skuConflict === true || data.products.some((product) => product.sku === sku)) {
      return refuse(409, DemoAdminCode.skuConflict, DemoAdminText.skuExists(sku))
    }
    /** Category of the new product. */
    const category = data.categories.find(
      (row) => row.id === textOr(body.categoryId, DemoAdminText.defaultCategory)
    )
    /** New product. */
    const created = createdProduct(body, `prod-${3001 + data.products.length}`, sku, category)
    data.products.unshift(created)
    data.productsById.set(created.id, created)
    category?.productIds.push(created.id)
    return json(201, created)
  }

  /** `GET /products/export.csv`: the filtered products as a CSV download. */
  #exportCsv(params: URLSearchParams): Response {
    return new Response(productsCsv(filterMockProducts(this.#dataset().products, params)), {
      status: 200,
      headers: {
        'content-type': DemoAdminText.csvType,
        'content-disposition': DemoAdminText.csvDisposition
      }
    })
  }

  /** Replaces product `id` in the list and the id index. */
  #storeProduct(id: string, updated: IMockProduct): void {
    /** Dataset. */
    const data = this.#dataset()
    data.productsById.set(id, updated)
    /** Position in the list. */
    const at = data.products.findIndex((product) => product.id === id)
    if (at >= 0) data.products[at] = updated
  }

  /** `GET /products/:id` (with its SKU matrix) and `PUT /products/:id` (save). */
  async #product(request: Request, id: string): Promise<Response> {
    /** Dataset. */
    const data = this.#dataset()
    /** Stored product. */
    const existing = data.productsById.get(id)
    if (existing === undefined) {
      return refuse(404, DemoAdminCode.notFound, DemoAdminText.productNotFound(id))
    }
    if (request.method === 'GET') return json(200, existing)
    if (request.method !== 'PUT') return methodNotAllowed()
    /** Save body. */
    const body = await bodyOf(request)
    /** SKU matrix of the body, if it carries one. */
    const skus = Array.isArray(body.skus) ? (body.skus as IMockSku[]) : undefined
    /** Whether the body moves the product onto another product's SKU. */
    const taken =
      typeof body.sku === 'string' &&
      body.sku !== existing.sku &&
      data.products.some((product) => product.id !== id && product.sku === body.sku)
    if (body.skuConflict === true || hasDuplicateSkuCode(skus) || taken) {
      return refuse(409, DemoAdminCode.skuConflict, DemoAdminText.skuDuplicate(id))
    }
    /** Saved product. */
    const updated = savedProduct(existing, body, skus ?? existing.skus)
    this.#storeProduct(id, updated)
    return json(200, updated)
  }

  /** `POST /products/:id/image`: counts the uploaded bytes and gives the product a new image. */
  async #productImage(request: Request, id: string): Promise<Response> {
    /** Stored product. */
    const existing = this.#dataset().productsById.get(id)
    if (existing === undefined) {
      return refuse(404, DemoAdminCode.notFound, DemoAdminText.productNotFound(id))
    }
    if (request.method !== 'POST') return methodNotAllowed()
    /** Size of the upload. */
    const bytes = (await request.arrayBuffer()).byteLength
    /** Address of the stored image. */
    const url = `/assets/uploads/${id}-${Date.now()}.webp`
    this.#storeProduct(id, { ...existing, imageUrl: url })
    return json(200, { ok: true, id, url, bytes })
  }

  /** `GET /categories` (rows and tree), `POST` (create) and `PUT` (save by `id` in the body). */
  async #categories(request: Request): Promise<Response> {
    /** Dataset. */
    const data = this.#dataset()
    if (request.method === 'GET') {
      return json(200, { items: data.categories, tree: buildCategoryTree(data.categories) })
    }
    if (request.method !== 'POST' && request.method !== 'PUT') return methodNotAllowed()
    /** Create or save body. */
    const body = await bodyOf(request)
    if (request.method === 'POST') {
      /** New category. */
      const created = createdCategory(body)
      data.categories.push(created)
      return json(201, { item: created, tree: buildCategoryTree(data.categories) })
    }
    /** Id of the saved category. */
    const id = typeof body.id === 'string' ? body.id : ''
    /** Position in the list. */
    const at = data.categories.findIndex((row) => row.id === id)
    if (at < 0) return refuse(404, DemoAdminCode.notFound, DemoAdminText.categoryNotFound(id))
    /** Saved category. */
    const updated = savedCategory(data.categories[at] as IMockCategory, body)
    data.categories[at] = updated
    return json(200, { item: updated, tree: buildCategoryTree(data.categories) })
  }

  /** `GET /dashboard`: the chart series and a live tick whose sequence grows on every read. */
  #dashboard(): Response {
    /** Dataset. */
    const data = this.#dataset()
    /** Sequence of this read. */
    const seq = data.liveTickSeq
    data.liveTickSeq += 1
    return json(200, {
      warehouses: data.warehouses,
      revenueTrend: data.revenueTrend,
      categoryShare: data.categoryShare,
      priceHistory: data.priceHistory,
      warehouseHeatmap: data.warehouseHeatmap,
      liveTick: {
        seq,
        timestamp: new Date().toISOString(),
        ordersPerMin: 24 + ((seq * 7) % 19),
        activeCarts: 142 + ((seq * 13) % 64),
        revenueToday: 68420 + seq * 349
      }
    })
  }

  /** `GET /orders`: a page of the orders passing the `status`, `warehouse` and `q` filters. */
  #orders(params: URLSearchParams): Response {
    /** Status filter. */
    const status = (params.get('status') ?? '').trim()
    /** Warehouse filter. */
    const warehouse = (params.get('warehouse') ?? '').trim()
    /** Lower-cased search text. */
    const q = (params.get('q') ?? '').trim().toLowerCase()
    /** Orders passing the filters, in stored order. */
    const filtered = this.#dataset().orders.filter((order) =>
      orderMatches(order, status, warehouse, q)
    )
    return json(200, pageOf(filtered, params, 15, 100))
  }

  /** `POST /orders/:id/advance`: moves the order one status on; a locked order is `409`. */
  #advanceOrder(id: string): Response {
    /** Dataset. */
    const data = this.#dataset()
    /** Stored order. */
    const existing = data.ordersById.get(id)
    if (existing === undefined) {
      return refuse(404, DemoAdminCode.notFound, DemoAdminText.orderNotFound(id))
    }
    if (existing.locked) {
      return refuse(409, DemoAdminCode.orderLocked, DemoAdminText.orderLocked(id))
    }
    /** Advanced order. */
    const updated: IMockOrder = {
      ...existing,
      status: ORDER_NEXT_STATUS[existing.status],
      updatedAt: new Date().toISOString()
    }
    data.ordersById.set(id, updated)
    /** Position in the list. */
    const at = data.orders.findIndex((order) => order.id === id)
    if (at >= 0) data.orders[at] = updated
    this.#events.push({
      id,
      orderNumber: updated.orderNumber,
      status: updated.status,
      at: updated.updatedAt
    })
    return json(200, { ok: true, order: updated })
  }
}
