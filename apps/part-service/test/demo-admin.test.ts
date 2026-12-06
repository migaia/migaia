/**
 * The Demo back office API: a dev service answers `/demo/admin/*` with the sample commerce data the
 * Demo product admin reads, so a copied Demo shows products, orders and charts. A service that is
 * not in dev mode has no such paths.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { removeData, startCatalog, type ICatalog } from './support.ts'

/** Console origin the dev service trusts. */
const CONSOLE = 'http://localhost:5176'
/** Dev service without Demo seeding. */
let dev: ICatalog
/** Service outside dev mode. */
let plain: ICatalog

beforeAll(async () => {
  dev = await startCatalog(['--dev', '--no-seed-demo', '--allow-origin', CONSOLE])
  plain = await startCatalog()
}, 60_000)

afterAll(async () => {
  await dev?.stop()
  await plain?.stop()
  if (dev !== undefined) removeData(dev)
  if (plain !== undefined) removeData(plain)
})

/** Requests `path` of the Demo API on the dev service. */
async function demo(path: string, init?: RequestInit): Promise<Response> {
  return fetch(`${dev.url}/demo/admin${path}`, init)
}

describe('Demo back office API', () => {
  it('pages the product list and omits the SKU matrix from list rows', async () => {
    const res = await demo('/products?page=2&pageSize=5')
    expect(res.status).toBe(200)
    const body = (await res.json()) as {
      items: { id: string; skus?: unknown }[]
      page: { index: number; size: number; total: number }
    }
    expect(body.page).toEqual({ index: 2, size: 5, total: 2000 })
    expect(body.items.map((item) => item.id)).toEqual([
      'prod-1006',
      'prod-1007',
      'prod-1008',
      'prod-1009',
      'prod-1010'
    ])
    expect(body.items[0]!.skus).toBeUndefined()
  })

  it('filters products by search text and status', async () => {
    const res = await demo('/products?q=aur-1001&status=active')
    const body = (await res.json()) as { items: { id: string }[]; page: { total: number } }
    expect(body.page.total).toBe(1)
    expect(body.items[0]!.id).toBe('prod-1001')
  })

  it('returns one product with its full SKU matrix and 404 for an unknown id', async () => {
    const found = await demo('/products/prod-1001')
    expect(found.status).toBe(200)
    expect(((await found.json()) as { skus: unknown[] }).skus).toHaveLength(1000)
    const missing = await demo('/products/prod-0')
    expect(missing.status).toBe(404)
    expect(((await missing.json()) as { code: string }).code).toBe('NOT_FOUND')
  })

  it('creates a product, then refuses the same SKU with 409', async () => {
    /** Request creating SKU `T-1`. */
    const create = (): Promise<Response> =>
      demo('/products', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ sku: 'T-1', name: 'Test Lamp', price: 12, stock: 3 })
      })
    const first = await create()
    expect(first.status).toBe(201)
    const created = (await first.json()) as { id: string; name: string }
    expect(created.name).toBe('Test Lamp')
    const saved = await demo(`/products/${created.id}`, {
      method: 'PUT',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ name: 'Test Lamp 2' })
    })
    expect(((await saved.json()) as { name: string }).name).toBe('Test Lamp 2')
    const second = await create()
    expect(second.status).toBe(409)
    expect(((await second.json()) as { code: string }).code).toBe('SKU_CONFLICT')
  })

  it('exports the filtered products as CSV', async () => {
    const res = await demo('/products/export.csv?q=aur-1001')
    expect(res.status).toBe(200)
    expect(res.headers.get('content-type')).toBe('text/csv; charset=utf-8')
    const lines = (await res.text()).trim().split('\n')
    expect(lines).toHaveLength(2)
    expect(lines[0]).toMatch(/^id,sku,name,/)
    expect(lines[1]).toMatch(/^prod-1001,AUR-1001,/)
  })

  it('lists categories as rows and as a tree, and lists carriers', async () => {
    const categories = (await (await demo('/categories')).json()) as {
      items: { id: string }[]
      tree: { id: string; children: { id: string }[] }[]
    }
    expect(categories.items).toHaveLength(13)
    expect(categories.tree.map((node) => node.id)).toEqual([
      'electronics',
      'apparel',
      'home',
      'accessories'
    ])
    expect(categories.tree[0]!.children.map((node) => node.id)).toEqual([
      'audio',
      'laptops',
      'phones'
    ])
    const carriers = (await (await demo('/carriers')).json()) as { items: unknown[] }
    expect(carriers.items).toHaveLength(6)
  })

  it('advances an order one status and refuses a locked order with 409', async () => {
    const listed = (await (await demo('/orders?status=pending&pageSize=1')).json()) as {
      items: { id: string; status: string }[]
    }
    const order = listed.items[0]!
    const advanced = await demo(`/orders/${order.id}/advance`, { method: 'POST' })
    expect(advanced.status).toBe(200)
    expect(((await advanced.json()) as { order: { status: string } }).order.status).toBe('paid')
    const locked = await demo('/orders/ord-lock-1/advance', { method: 'POST' })
    expect(locked.status).toBe(409)
    expect(((await locked.json()) as { code: string }).code).toBe('ORDER_LOCKED')
  })

  it('serves the dashboard series with a live tick that moves on each read', async () => {
    /** One dashboard read. */
    const read = async (): Promise<{ revenueTrend: unknown[]; liveTick: { seq: number } }> =>
      (await (await demo('/dashboard')).json()) as {
        revenueTrend: unknown[]
        liveTick: { seq: number }
      }
    const first = await read()
    const second = await read()
    expect(first.revenueTrend).toHaveLength(30)
    expect(second.liveTick.seq).toBe(first.liveTick.seq + 1)
  })

  it('answers unknown paths, wrong methods and broken JSON with a coded error', async () => {
    const unknown = await demo('/nothing')
    expect(unknown.status).toBe(404)
    const method = await demo('/carriers', { method: 'POST' })
    expect(method.status).toBe(405)
    expect(((await method.json()) as { code: string }).code).toBe('METHOD_NOT_ALLOWED')
    const broken = await demo('/products', { method: 'POST', body: '{' })
    expect(broken.status).toBe(400)
    expect(((await broken.json()) as { code: string }).code).toBe('BAD_REQUEST')
  })

  it('refuses a JSON body that is not an object with 400', async () => {
    for (const body of ['null', '[]', '"text"']) {
      /** Answer to a create with a non-object body. */
      const res = await demo('/products', { method: 'POST', body })
      expect(res.status).toBe(400)
      expect(((await res.json()) as { code: string }).code).toBe('BAD_REQUEST')
    }
    /** Answer to a category update with a non-object body. */
    const put = await demo('/categories', { method: 'PUT', body: 'null' })
    expect(put.status).toBe(400)
  })

  it('lets a trusted app origin read it from the browser', async () => {
    const res = await demo('/carriers', { headers: { origin: CONSOLE } })
    expect(res.headers.get('access-control-allow-origin')).toBe(CONSOLE)
  })

  it('does not exist on a service outside dev mode', async () => {
    const res = await fetch(`${plain.url}/demo/admin/carriers`)
    expect(res.status).toBe(404)
  })
})
