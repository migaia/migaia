/**
 * Real Chromium test of the end-user page agent in the production build of
 * `examples/product-admin`: with `?agent=demo` the app exposes a demo agent bridge; an agent whose
 * policy allows only interface actions and advancing one chosen row sees the declared advance
 * buttons and the search box, advances the allowed row (its status changes on screen), is refused
 * with `AGENT_ACTION_DENIED` on another row (its status stays), and every request is audited in
 * order.
 */
import { mkdtempSync, rmSync } from 'node:fs'
import { once } from 'node:events'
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

/** Test helpers the page script installs on `window`. */
type IAgentWindow = {
  partAgent?: unknown
  snapText: () => Promise<string>
  tryAct: (request: { address: string; itemIndex?: number; event: string }) => Promise<string>
  audit: { op: string; outcome: string; itemIndex?: number; code?: string }[]
}

/**
 * Page script creating the test agent through the demo bridge: `authorize` allows snapshots,
 * interface actions and actions on row `allowed`; `audit` keeps every record.
 */
function agentScript(allowed: number): string {
  return `
window.audit = []
const agent = window.partAgent.create({
  agent: 'ops-bot',
  authorize: (r) => r.op === 'snapshot' || r.kind === 'ui' || r.itemIndex === ${allowed},
  audit: (record) => window.audit.push(record)
})
window.snapText = () => agent.snapshot().then((s) => s.text)
window.tryAct = (request) => agent.act(request).then(() => 'ok', (e) => e.code)
`
}

/** Order ids of table rows `trs`, in row order. */
function orderIds(trs: Element[]): string[] {
  /** Ids collected. */
  const ids: string[] = []
  for (const tr of trs) ids.push(tr.getAttribute('data-order-id') ?? '')
  return ids
}

/** Ids of orders on `api`'s first page that can still advance. */
async function advanceable(api: string): Promise<Set<string>> {
  /** First page. */
  const listed = (await (await fetch(`${api}/orders?page=1&pageSize=15`)).json()) as {
    items: { id: string; status: string; locked: boolean }[]
  }
  /** Advanceable ids. */
  const ids = new Set<string>()
  for (const o of listed.items) if (!o.locked && o.status !== 'delivered') ids.add(o.id)
  return ids
}

/** Address of the row advance button on the orders page. */
const ADVANCE = 'node:orders/order-advance'

describe('examples/product-admin page agent in Chromium', () => {
  it('lets an authorized agent advance one row and refuses another', async () => {
    /** Work directory. */
    const root = mkdtempSync(join(tmpdir(), 'product-admin-agent-'))
    tempDirs.push(root)
    /** Service port. */
    const port = await freePort()
    /** Back office address of the service. */
    const api = `http://127.0.0.1:${port}/demo/admin`
    /** Built app. */
    const dist = await buildApp(root, api)
    /** Static server of the built app. */
    const site = await startStaticServer(dist)
    /** Running service. */
    const service = await startService(port, join(root, 'data'), site.origin)
    /** Chromium. */
    const pw = rootRequire('@playwright/test') as typeof import('@playwright/test')
    const browser = await pw.chromium.launch()
    try {
      /** Orders page with the demo agent bridge. */
      const page = await browser.newPage()
      await page.goto(`${site.origin}/orders?agent=demo`)
      await expect
        .poll(() => page.locator('tr[data-order-id]').count(), { timeout: 20_000 })
        .toBeGreaterThan(1)
      /** Advanceable order ids. */
      const open = await advanceable(api)
      /** Order ids of the rows on screen, in row order. */
      const rows = await page.locator('tr[data-order-id]').evaluateAll(orderIds)
      /** Row index of the first order that can advance. */
      const allowed = rows.findIndex((id) => open.has(id))
      /** Row index of another order that can advance. */
      const refused = rows.findIndex((id, i) => i !== allowed && open.has(id))
      expect(allowed).toBeGreaterThanOrEqual(0)
      expect(refused).toBeGreaterThanOrEqual(0)
      /** Row texts before any action. */
      const before = await page.locator('tr[data-order-id]').allTextContents()
      await page.addScriptTag({ content: agentScript(allowed) })

      /** Snapshot text. */
      const text = await page.evaluate(() => (window as unknown as IAgentWindow).snapText())
      expect(text).toContain(`[${ADVANCE}#${allowed}] button`)
      expect(text).toContain('[node:orders/orders-search-input] ')
      expect(text).toContain('press(write)')

      /** Outcome of advancing the allowed row. */
      const ok = await page.evaluate(
        (request) => (window as unknown as IAgentWindow).tryAct(request),
        { address: ADVANCE, itemIndex: allowed, event: 'press' }
      )
      expect(ok).toBe('ok')
      await expect
        .poll(() => page.locator('tr[data-order-id]').nth(allowed).textContent(), {
          timeout: 10_000
        })
        .not.toBe(before[allowed])

      /** Outcome of advancing the refused row. */
      const denied = await page.evaluate(
        (request) => (window as unknown as IAgentWindow).tryAct(request),
        { address: ADVANCE, itemIndex: refused, event: 'press' }
      )
      expect(denied).toBe('AGENT_ACTION_DENIED')
      expect(await page.locator('tr[data-order-id]').nth(refused).textContent()).toBe(
        before[refused]
      )

      /** Audit records in order. */
      const audit = await page.evaluate(() => (window as unknown as IAgentWindow).audit)
      expect(audit.map((r) => [r.op, r.outcome, r.itemIndex, r.code])).toEqual([
        ['snapshot', 'ok', undefined, undefined],
        ['act', 'ok', allowed, undefined],
        ['act', 'denied', refused, 'AGENT_ACTION_DENIED']
      ])

      /** Same page without the opt-in. */
      const plain = await browser.newPage()
      await plain.goto(`${site.origin}/orders`)
      await expect
        .poll(() => plain.locator('tr[data-order-id]').count(), { timeout: 20_000 })
        .toBeGreaterThan(0)
      expect(
        await plain.evaluate(() => (window as unknown as IAgentWindow).partAgent === undefined)
      ).toBe(true)
    } finally {
      await browser.close()
      await stopService(service)
      site.server.close()
      await once(site.server, 'close')
    }
  }, 240_000)
})
