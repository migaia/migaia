/**
 * Real Chromium test of the order event stream in the production build of `examples/product-admin`
 * against a dev part-service: the orders list follows an advanced order without a page reload, the
 * dashboard feed shows the event, and after the service restarts on the same port the connection
 * goes through `reconnecting` back to `open`, the list shows the newest status, and no event id
 * repeats in the feed.
 */
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterAll, describe, expect, it } from 'vitest'
import {
  buildApp,
  freePort,
  rootRequire,
  startService,
  startStaticServer,
  stopService
} from './live-service.ts'

/** Temp directories removed after the suite. */
const tempDirs: string[] = []

afterAll(() => {
  for (const dir of tempDirs.splice(0)) rmSync(dir, { recursive: true, force: true })
})

/** Orders that can still advance, from the first page the orders list shows. */
async function advanceableOrders(api: string): Promise<string[]> {
  /** First page. */
  const res = await fetch(`${api}/orders?page=1&pageSize=15`)
  /** Orders of the page. */
  const items = ((await res.json()) as { items: { id: string; status: string; locked: boolean }[] })
    .items
  return items.filter((o) => !o.locked && o.status !== 'delivered').map((o) => o.id)
}

/** Advances order `id` and returns its new status. */
async function advance(api: string, id: string): Promise<string> {
  /** Advance answer. */
  const res = await fetch(`${api}/orders/${id}/advance`, { method: 'POST' })
  return ((await res.json()) as { order: { status: string } }).order.status
}

describe('examples/product-admin order event stream in Chromium', () => {
  it('follows advanced orders live and recovers after the service restarts', async () => {
    /** Work directory. */
    const root = mkdtempSync(join(tmpdir(), 'product-admin-events-'))
    tempDirs.push(root)
    /** Service port, kept across the restart. */
    const port = await freePort()
    /** Back office address of the service. */
    const api = `http://127.0.0.1:${port}/demo/admin`
    /** Service data directory, kept across the restart. */
    const data = join(root, 'data')
    /** Built app. */
    const dist = await buildApp(root, api)
    /** Static server of the built app. */
    const site = await startStaticServer(dist)
    /** Running service. */
    let service = await startService(port, data, site.origin)
    /** Chromium. */
    const pw = rootRequire('@playwright/test') as typeof import('@playwright/test')
    const browser = await pw.chromium.launch()
    try {
      /** Preflight of the stream from the app origin. */
      const preflight = await fetch(`${api}/orders/events`, {
        method: 'OPTIONS',
        headers: {
          origin: site.origin,
          'access-control-request-method': 'GET',
          'access-control-request-headers': 'last-event-id'
        }
      })
      /** Allowed headers, lower case. */
      const allowed = (preflight.headers.get('access-control-allow-headers') ?? '')
        .toLowerCase()
        .split(/,\s*/)
      expect(allowed).toContain('last-event-id')
      expect(allowed).not.toContain('*')

      /** Orders page. */
      const orders = await browser.newPage()
      /** Dashboard page. */
      const dashboard = await browser.newPage()
      await orders.goto(`${site.origin}/orders`)
      await dashboard.goto(`${site.origin}/dashboard`)
      for (const page of [orders, dashboard]) {
        await expect
          .poll(
            () =>
              page
                .getByTestId(`${page === orders ? 'orders' : 'dashboard'}-stream-state`)
                .textContent(),
            {
              timeout: 20_000
            }
          )
          .toContain('open')
      }
      await orders.evaluate(() => {
        ;(window as unknown as { __sameDocument?: boolean }).__sameDocument = true
      })

      const [first, second] = await advanceableOrders(api)
      /** New status of the first order. */
      const firstStatus = await advance(api, first as string)
      await expect
        .poll(() => orders.locator(`tr[data-order-id="${first}"]`).textContent(), {
          timeout: 10_000
        })
        .toContain(firstStatus)
      expect(
        await orders.evaluate(
          () => (window as unknown as { __sameDocument?: boolean }).__sameDocument
        )
      ).toBe(true)
      await expect
        .poll(() => dashboard.locator(`[data-order-id="${first}"]`).count(), { timeout: 10_000 })
        .toBeGreaterThan(0)

      await stopService(service)
      await expect
        .poll(() => dashboard.getByTestId('dashboard-stream-state').textContent(), {
          timeout: 10_000
        })
        .toContain('reconnecting')
      service = await startService(port, data, site.origin)
      /** New status of the second order, advanced after the restart. */
      const secondStatus = await advance(api, second as string)
      await expect
        .poll(() => dashboard.getByTestId('dashboard-stream-state').textContent(), {
          timeout: 20_000
        })
        .toContain('open')
      await expect
        .poll(() => orders.locator(`tr[data-order-id="${second}"]`).textContent(), {
          timeout: 20_000
        })
        .toContain(secondStatus)
      /** Event ids in the dashboard feed. */
      const ids = await dashboard
        .locator('[data-event-id]')
        .evaluateAll((rows) => rows.map((row) => row.getAttribute('data-event-id')))
      expect(ids.length).toBeGreaterThan(0)
      expect(new Set(ids).size).toBe(ids.length)
    } finally {
      await browser.close()
      await stopService(service)
      await new Promise<void>((done) => site.server.close(() => done()))
    }
  }, 240_000)
})
