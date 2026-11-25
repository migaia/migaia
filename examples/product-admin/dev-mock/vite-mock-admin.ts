/**
 * Dev-only realistic E-Commerce Admin mock API (`framework/vite-mock-admin.ts`, Wave 8): Serves
 * `/__api/admin/*` endpoints backed by an in-memory 2,000-product / 1,000-SKU dataset.
 */
import type { IncomingMessage, ServerResponse } from 'node:http'
import { consumeUploadBody, readRequestBody, sendJson } from './vite-http.ts'
import {
  buildCategoryTree,
  buildProductsCsvBuffer,
  filterMockProducts,
  hasDuplicateSkuCode,
  parseNumParam
} from './vite-mock-helpers.ts'
import {
  createMockAdminDataset,
  type IMockAdminDataset,
  type IMockCategory,
  type IMockOrder,
  type IMockProduct,
  type IMockSku
} from './vite-mock-seed.ts'

/** Ordered order lifecycle transitions for `POST /__api/admin/orders/:id/advance`. */
const ORDER_NEXT_STATUS: Readonly<Record<IMockOrder['status'], IMockOrder['status']>> = {
  pending: 'paid',
  paid: 'packed',
  packed: 'shipped',
  shipped: 'delivered',
  delivered: 'delivered'
}

/** Lazy in-memory mock server handling all `/__api/admin/*` endpoints. */
export class AdminMockServer {
  /** Lazily initialized e-commerce dataset. */
  #data?: IMockAdminDataset

  /** Returns the seeded dataset, creating it once on first request. */
  #dataset(): IMockAdminDataset {
    if (this.#data === undefined) this.#data = createMockAdminDataset()
    return this.#data
  }

  /** Handles `GET /__api/admin/products`, `GET /export.csv`, and `POST /__api/admin/products`. */
  async #handleProductsCollection(
    req: IncomingMessage,
    res: ServerResponse,
    url: URL
  ): Promise<void> {
    const data = this.#dataset()
    if (url.pathname === '/__api/admin/products/export.csv' && req.method === 'GET') {
      const buf = buildProductsCsvBuffer(filterMockProducts(data.products, url.searchParams))
      res.statusCode = 200
      res.setHeader('content-type', 'text/csv; charset=utf-8')
      res.setHeader('content-disposition', 'attachment; filename="products-export.csv"')
      res.setHeader('content-length', String(buf.byteLength))
      res.end(buf)
      return
    }
    if (req.method === 'GET') {
      const filtered = filterMockProducts(data.products, url.searchParams)
      const index = Math.max(1, Math.trunc(parseNumParam(url.searchParams.get('page')) ?? 1))
      const size = Math.max(
        1,
        Math.min(200, Math.trunc(parseNumParam(url.searchParams.get('pageSize')) ?? 20))
      )
      const start = (index - 1) * size
      const items = filtered.slice(start, start + size).map((p) => ({ ...p, skus: undefined }))
      sendJson(res, 200, { items, page: { index, size, total: filtered.length } })
      return
    }
    if (req.method === 'POST') {
      const body = JSON.parse(await readRequestBody(req)) as Record<string, unknown>
      const reqSku =
        typeof body.sku === 'string' && body.sku.length > 0 ? body.sku : `SKU-${Date.now()}`
      if (body.skuConflict === true || data.products.some((p) => p.sku === reqSku)) {
        sendJson(res, 409, { code: 'SKU_CONFLICT', message: `SKU "${reqSku}" already exists` })
        return
      }
      const nextId = `prod-${3001 + data.products.length}`
      const categoryId =
        typeof body.categoryId === 'string' && body.categoryId.length > 0
          ? body.categoryId
          : 'audio'
      const matchedCat = data.categories.find((c) => c.id === categoryId)
      const created: IMockProduct = {
        id: nextId,
        sku: reqSku,
        name:
          typeof body.name === 'string' && body.name.length > 0
            ? body.name
            : `Catalog Item ${nextId}`,
        brand: typeof body.brand === 'string' && body.brand.length > 0 ? body.brand : 'Aurora',
        categoryId,
        parentCategoryId: matchedCat?.parentId ?? categoryId,
        price: typeof body.price === 'number' ? body.price : Number(body.price ?? 99),
        cost: typeof body.cost === 'number' ? body.cost : 48,
        stock: typeof body.stock === 'number' ? body.stock : Number(body.stock ?? 50),
        status: body.status === 'draft' || body.status === 'archived' ? body.status : 'active',
        promotion: body.promotion === true,
        gift: body.gift === true,
        banned: body.banned === true,
        listingTime: new Date().toISOString(),
        promoTime: body.promotion === true ? new Date().toISOString() : null,
        rating: 4.7,
        sales30d: 0,
        imageUrl:
          typeof body.imageUrl === 'string' ? body.imageUrl : '/assets/products/new-item.webp',
        attributes: (body.attributes as Record<string, string> | undefined) ?? {},
        variations: (body.variations as IMockProduct['variations'] | undefined) ?? [],
        skuCount: Array.isArray(body.skus) ? body.skus.length : 1,
        skus: (body.skus as IMockSku[] | undefined) ?? []
      }
      data.products.unshift(created)
      data.productsById.set(created.id, created)
      matchedCat?.productIds.push(created.id)
      sendJson(res, 201, created)
      return
    }
    sendJson(res, 405, { code: 'METHOD_NOT_ALLOWED', message: 'Method not allowed' })
  }

  /** Handles `GET/PUT /__api/admin/products/:id` and `POST /__api/admin/products/:id/image`. */
  async #handleProductItem(
    req: IncomingMessage,
    res: ServerResponse,
    id: string,
    isImage: boolean
  ): Promise<void> {
    const data = this.#dataset()
    const existing = data.productsById.get(id)
    if (existing === undefined) {
      sendJson(res, 404, { code: 'NOT_FOUND', message: `Product "${id}" not found` })
      return
    }
    if (isImage && req.method === 'POST') {
      const { bytes } = await consumeUploadBody(req)
      const url = `/assets/uploads/${id}-${Date.now()}.webp`
      const updated: IMockProduct = { ...existing, imageUrl: url }
      data.productsById.set(id, updated)
      const idx = data.products.findIndex((p) => p.id === id)
      if (idx >= 0) data.products[idx] = updated
      sendJson(res, 200, { ok: true, id, url, bytes })
      return
    }
    if (req.method === 'GET') {
      sendJson(res, 200, existing)
      return
    }
    if (req.method === 'PUT') {
      const body = JSON.parse(await readRequestBody(req)) as Record<string, unknown>
      const incomingSkus = Array.isArray(body.skus) ? (body.skus as IMockSku[]) : undefined
      const incomingSku = typeof body.sku === 'string' ? body.sku : undefined
      if (
        body.skuConflict === true ||
        hasDuplicateSkuCode(incomingSkus) ||
        (incomingSku !== undefined &&
          incomingSku !== existing.sku &&
          data.products.some((p) => p.id !== id && p.sku === incomingSku))
      ) {
        sendJson(res, 409, {
          code: 'SKU_CONFLICT',
          message: `Duplicate SKU detected while updating "${id}"`
        })
        return
      }
      const nextSkus = incomingSkus ?? existing.skus
      const updated: IMockProduct = {
        ...existing,
        ...(typeof body.name === 'string' ? { name: body.name } : {}),
        ...(typeof body.brand === 'string' ? { brand: body.brand } : {}),
        ...(incomingSku === undefined ? {} : { sku: incomingSku }),
        ...(typeof body.categoryId === 'string' ? { categoryId: body.categoryId } : {}),
        ...(typeof body.price === 'number' ? { price: body.price } : {}),
        ...(typeof body.stock === 'number' ? { stock: body.stock } : {}),
        ...(typeof body.promotion === 'boolean' ? { promotion: body.promotion } : {}),
        ...(typeof body.gift === 'boolean' ? { gift: body.gift } : {}),
        ...(typeof body.banned === 'boolean' ? { banned: body.banned } : {}),
        ...(body.status === 'active' || body.status === 'draft' || body.status === 'archived'
          ? { status: body.status }
          : {}),
        ...(body.attributes && typeof body.attributes === 'object'
          ? { attributes: body.attributes as Record<string, string> }
          : {}),
        ...(Array.isArray(body.variations)
          ? { variations: body.variations as IMockProduct['variations'] }
          : {}),
        skus: nextSkus,
        skuCount: nextSkus.length
      }
      data.productsById.set(id, updated)
      const idx = data.products.findIndex((p) => p.id === id)
      if (idx >= 0) data.products[idx] = updated
      sendJson(res, 200, updated)
      return
    }
    sendJson(res, 405, { code: 'METHOD_NOT_ALLOWED', message: 'Method not allowed' })
  }

  /** Handles `GET/POST/PUT /__api/admin/categories`. */
  async #handleCategories(req: IncomingMessage, res: ServerResponse): Promise<void> {
    const data = this.#dataset()
    if (req.method === 'GET') {
      sendJson(res, 200, { items: data.categories, tree: buildCategoryTree(data.categories) })
      return
    }
    const body = JSON.parse(await readRequestBody(req)) as Record<string, unknown>
    if (req.method === 'POST') {
      const name =
        typeof body.name === 'string' && body.name.length > 0 ? body.name : 'New Category'
      const id =
        typeof body.id === 'string' && body.id.length > 0
          ? body.id
          : name.toLowerCase().replace(/[^a-z0-9]+/g, '-')
      const created: IMockCategory = {
        id,
        name,
        parentId:
          typeof body.parentId === 'string' && body.parentId.length > 0 ? body.parentId : null,
        attributes: Array.isArray(body.attributes) ? (body.attributes as string[]) : [],
        variations: Array.isArray(body.variations) ? (body.variations as string[]) : [],
        productIds: Array.isArray(body.productIds) ? [...(body.productIds as string[])] : []
      }
      data.categories.push(created)
      sendJson(res, 201, { item: created, tree: buildCategoryTree(data.categories) })
      return
    }
    if (req.method === 'PUT') {
      const id = typeof body.id === 'string' ? body.id : ''
      const idx = data.categories.findIndex((c) => c.id === id)
      if (idx < 0) {
        sendJson(res, 404, { code: 'NOT_FOUND', message: `Category "${id}" not found` })
        return
      }
      const prev = data.categories[idx]
      const updated: IMockCategory = {
        ...prev,
        ...(typeof body.name === 'string' ? { name: body.name } : {}),
        ...(body.parentId !== undefined
          ? { parentId: typeof body.parentId === 'string' ? body.parentId : null }
          : {}),
        ...(Array.isArray(body.attributes) ? { attributes: body.attributes as string[] } : {}),
        ...(Array.isArray(body.variations) ? { variations: body.variations as string[] } : {}),
        ...(Array.isArray(body.productIds)
          ? { productIds: [...(body.productIds as string[])] }
          : {})
      }
      data.categories[idx] = updated
      sendJson(res, 200, { item: updated, tree: buildCategoryTree(data.categories) })
      return
    }
    sendJson(res, 405, { code: 'METHOD_NOT_ALLOWED', message: 'Method not allowed' })
  }

  /** Handles `GET /__api/admin/orders` and `POST /__api/admin/orders/:id/advance`. */
  #handleOrders(req: IncomingMessage, res: ServerResponse, url: URL): void {
    const data = this.#dataset()
    const advanceMatch = /^\/__api\/admin\/orders\/([^/]+)\/advance$/.exec(url.pathname)
    if (advanceMatch && req.method === 'POST') {
      const id = decodeURIComponent(advanceMatch[1])
      const existing = data.ordersById.get(id)
      if (existing === undefined) {
        sendJson(res, 404, { code: 'NOT_FOUND', message: `Order "${id}" not found` })
        return
      }
      if (existing.locked || id === 'ord-lock-1') {
        sendJson(res, 409, {
          code: 'ORDER_LOCKED',
          message: `Order "${id}" is locked by fulfillment audit and cannot be advanced`
        })
        return
      }
      const updated: IMockOrder = {
        ...existing,
        status: ORDER_NEXT_STATUS[existing.status],
        updatedAt: new Date().toISOString()
      }
      data.ordersById.set(id, updated)
      const idx = data.orders.findIndex((o) => o.id === id)
      if (idx >= 0) data.orders[idx] = updated
      sendJson(res, 200, { ok: true, order: updated })
      return
    }
    if (req.method === 'GET') {
      const status = (url.searchParams.get('status') ?? '').trim()
      const warehouse = (url.searchParams.get('warehouse') ?? '').trim()
      const q = (url.searchParams.get('q') ?? '').trim().toLowerCase()
      const filtered: IMockOrder[] = []
      for (const o of data.orders) {
        if (status.length > 0 && status !== 'all' && o.status !== status) continue
        if (warehouse.length > 0 && warehouse !== 'all' && o.warehouse !== warehouse) continue
        if (
          q.length > 0 &&
          !o.orderNumber.toLowerCase().includes(q) &&
          !o.customerName.toLowerCase().includes(q) &&
          !o.id.toLowerCase().includes(q)
        ) {
          continue
        }
        filtered.push(o)
      }
      const index = Math.max(1, Math.trunc(parseNumParam(url.searchParams.get('page')) ?? 1))
      const size = Math.max(
        1,
        Math.min(100, Math.trunc(parseNumParam(url.searchParams.get('pageSize')) ?? 15))
      )
      const start = (index - 1) * size
      sendJson(res, 200, {
        items: filtered.slice(start, start + size),
        page: { index, size, total: filtered.length }
      })
      return
    }
    sendJson(res, 405, { code: 'METHOD_NOT_ALLOWED', message: 'Method not allowed' })
  }

  /** Top-level HTTP dispatcher for `/__api/admin/*`. */
  async handleRequest(req: IncomingMessage, res: ServerResponse): Promise<void> {
    const url = new URL(req.url ?? '/', 'http://localhost')
    try {
      if (
        url.pathname === '/__api/admin/products' ||
        url.pathname === '/__api/admin/products/export.csv'
      ) {
        await this.#handleProductsCollection(req, res, url)
        return
      }
      const productImageMatch = /^\/__api\/admin\/products\/([^/]+)\/image$/.exec(url.pathname)
      if (productImageMatch) {
        await this.#handleProductItem(req, res, decodeURIComponent(productImageMatch[1]), true)
        return
      }
      const productMatch = /^\/__api\/admin\/products\/([^/]+)$/.exec(url.pathname)
      if (productMatch) {
        await this.#handleProductItem(req, res, decodeURIComponent(productMatch[1]), false)
        return
      }
      if (url.pathname === '/__api/admin/categories') {
        await this.#handleCategories(req, res)
        return
      }
      if (url.pathname === '/__api/admin/carriers' && req.method === 'GET') {
        sendJson(res, 200, { items: this.#dataset().carriers })
        return
      }
      if (url.pathname === '/__api/admin/dashboard' && req.method === 'GET') {
        const data = this.#dataset()
        const seq = data.liveTickSeq++
        sendJson(res, 200, {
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
        return
      }
      if (
        url.pathname === '/__api/admin/orders' ||
        url.pathname.startsWith('/__api/admin/orders/')
      ) {
        this.#handleOrders(req, res, url)
        return
      }
      sendJson(res, 404, {
        code: 'NOT_FOUND',
        message: `Unknown admin API endpoint "${url.pathname}"`
      })
    } catch (error) {
      sendJson(res, 400, {
        code: 'BAD_REQUEST',
        message: error instanceof Error ? error.message : String(error)
      })
    }
  }
}
