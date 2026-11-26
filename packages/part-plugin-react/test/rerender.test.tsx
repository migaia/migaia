import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { buildGraph, generate, scanProject } from '@migaia/part-host'
import { reactTarget } from '../src/index.ts'
import { buildTestViteAliases } from './helpers/vite-aliases.ts'

/** Repo root used to load root Vite and Playwright Chromium without extra package deps. */
const REPO_ROOT = resolve(import.meta.dirname, '../../..')

/** Node require rooted at the workspace root package.json. */
const rootRequire = createRequire(join(REPO_ROOT, 'package.json'))

/** Temporary directories removed after each test. */
const temps: string[] = []

afterEach(() => {
  for (const dir of temps.splice(0)) rmSync(dir, { recursive: true, force: true })
})

/** Creates an orders project with filter bar, currency picker, table, and summary nodes. */
function createOrdersRerenderProject(): string {
  /** Temporary project root. */
  const root = mkdtempSync(join(tmpdir(), 'tianshu-rerender-'))
  temps.push(root)
  mkdirSync(join(root, 'stores'), { recursive: true })
  mkdirSync(join(root, 'derives'), { recursive: true })
  mkdirSync(join(root, 'effects'), { recursive: true })
  mkdirSync(join(root, 'contexts'), { recursive: true })
  mkdirSync(join(root, 'parts', 'shell'), { recursive: true })
  mkdirSync(join(root, 'parts', 'filter-bar'), { recursive: true })
  mkdirSync(join(root, 'parts', 'currency-bar'), { recursive: true })
  mkdirSync(join(root, 'parts', 'order-table'), { recursive: true })
  mkdirSync(join(root, 'parts', 'summary-badge'), { recursive: true })
  mkdirSync(join(root, 'pages'), { recursive: true })

  writeFileSync(join(root, 'part.project.json'), JSON.stringify({ org: 'acme', project: 'perf' }))
  writeFileSync(
    join(root, 'stores', 'orders.ts'),
    [
      `import { defineStore } from '@migaia/part-host'`,
      `export default defineStore({ initial: 'initial' })`,
      `export const initial = { items: [{ id: '1', status: 'open', amount: 100 }, { id: '2', status: 'paid', amount: 200 }] }`,
      ''
    ].join('\n')
  )
  writeFileSync(
    join(root, 'stores', 'filters.ts'),
    `import { defineStore } from '@migaia/part-host'\nexport default defineStore({ initial: 'initial' })\nexport const initial = { status: 'all' }\n`
  )
  writeFileSync(
    join(root, 'stores', 'prefs.ts'),
    `import { defineStore } from '@migaia/part-host'\nexport default defineStore({ initial: 'initial' })\nexport const initial = { currency: 'USD' }\n`
  )
  writeFileSync(
    join(root, 'contexts', 'shop.ts'),
    `import { defineContext } from '@migaia/part-host'\nexport default defineContext({ fields: { currency: { store: 'prefs', select: 'currency' } } })\n`
  )
  writeFileSync(
    join(root, 'derives', 'visible-orders.ts'),
    [
      `import { defineDerive } from '@migaia/part-host'`,
      `export default defineDerive({ reads: ['orders.items', 'filters.status'], compute: 'computeVisible' })`,
      `export function computeVisible(deps: any) {`,
      `  const items = deps.orders.items as readonly { readonly id: string; readonly status: string; readonly amount: number }[]`,
      `  const st = deps.filters.status as string`,
      `  return st === 'all' ? items : items.filter((item) => item.status === st)`,
      `}`,
      ''
    ].join('\n')
  )
  writeFileSync(
    join(root, 'effects', 'advance-order.ts'),
    [
      `import { defineEffect } from '@migaia/part-host'`,
      `export default defineEffect({ run: 'runAdvance', reads: ['orders'], writes: ['orders'], resources: [] })`,
      `export function runAdvance(ctx: any) {`,
      `  const items = ctx.stores.orders.get().items.map((item: any, idx: number) => idx === 0 ? { ...item, status: 'shipped' } : item)`,
      `  ctx.stores.orders.setField('items', items)`,
      `}`,
      ''
    ].join('\n')
  )
  writeFileSync(
    join(root, 'parts', 'shell', 'index.tsx'),
    `import { definePart } from '@migaia/part-host'\nexport default definePart({ component: 'Shell', props: {}, events: [], container: true })\nexport function Shell(props: { readonly children?: any }) { return <div>{props.children}</div> }\n`
  )
  writeFileSync(
    join(root, 'parts', 'filter-bar', 'index.tsx'),
    [
      `import { definePart } from '@migaia/part-host'`,
      `export default definePart({ component: 'FilterBar', props: { status: 'string' }, events: ['pick', 'reset'] })`,
      `export function FilterBar(props: { readonly status?: string; readonly onPick?: (v: string) => void; readonly onReset?: () => void }) {`,
      `  const counters = ((window as any).__genRenders ??= { filter: 0, currency: 0, table: 0, summary: 0 })`,
      `  counters.filter += 1`,
      `  return <div><span data-testid="gen-filter">{props.status}</span><button data-testid="gen-f-open" onClick={() => props.onPick?.('open')}>Open</button><button data-testid="gen-f-paid" onClick={() => props.onPick?.('paid')}>Paid</button><button data-testid="gen-f-reset" onClick={() => props.onReset?.()}>Reset</button></div>`,
      `}`,
      ''
    ].join('\n')
  )
  writeFileSync(
    join(root, 'parts', 'currency-bar', 'index.tsx'),
    [
      `import { definePart } from '@migaia/part-host'`,
      `export default definePart({ component: 'CurrencyBar', props: { currency: 'string' }, events: ['change'] })`,
      `export function CurrencyBar(props: { readonly currency?: string; readonly onChange?: (v: string) => void }) {`,
      `  const counters = ((window as any).__genRenders ??= { filter: 0, currency: 0, table: 0, summary: 0 })`,
      `  counters.currency += 1`,
      `  return <div><span data-testid="gen-currency">{props.currency}</span><button data-testid="gen-c-eur" onClick={() => props.onChange?.('EUR')}>EUR</button><button data-testid="gen-c-usd" onClick={() => props.onChange?.('USD')}>USD</button></div>`,
      `}`,
      ''
    ].join('\n')
  )
  writeFileSync(
    join(root, 'parts', 'order-table', 'index.tsx'),
    [
      `import { definePart } from '@migaia/part-host'`,
      `export default definePart({ component: 'OrderTable', props: { rows: 'array', currency: 'string' }, events: ['advance'] })`,
      `export function OrderTable(props: { readonly rows?: readonly any[]; readonly currency?: string; readonly onAdvance?: () => void }) {`,
      `  const counters = ((window as any).__genRenders ??= { filter: 0, currency: 0, table: 0, summary: 0 })`,
      `  counters.table += 1`,
      `  return <div><span data-testid="gen-rows">{(props.rows ?? []).length}:{props.currency}</span><button data-testid="gen-advance" onClick={() => props.onAdvance?.()}>Advance</button></div>`,
      `}`,
      ''
    ].join('\n')
  )
  writeFileSync(
    join(root, 'parts', 'summary-badge', 'index.tsx'),
    [
      `import { definePart } from '@migaia/part-host'`,
      `export default definePart({ component: 'SummaryBadge', props: { count: 'number' }, events: [] })`,
      `export function SummaryBadge(props: { readonly count?: number }) {`,
      `  const counters = ((window as any).__genRenders ??= { filter: 0, currency: 0, table: 0, summary: 0 })`,
      `  counters.summary += 1`,
      `  return <span data-testid="gen-summary">{props.count}</span>`,
      `}`,
      ''
    ].join('\n')
  )
  writeFileSync(
    join(root, 'pages', 'orders.json'),
    JSON.stringify({
      id: 'orders',
      route: '/',
      root: {
        id: 'root-shell',
        part: 'shell',
        context: 'shop',
        children: [
          {
            id: 'filter-node',
            part: 'filter-bar',
            bind: { status: { store: 'filters', select: 'status' } },
            on: {
              pick: {
                steps: [{ set: { store: 'filters', select: 'status' }, value: { $event: true } }]
              },
              reset: {
                steps: [{ set: { store: 'filters', select: 'status' }, value: 'all' }]
              }
            }
          },
          {
            id: 'currency-node',
            part: 'currency-bar',
            bind: { currency: { store: 'prefs', select: 'currency' } },
            on: {
              change: {
                steps: [{ set: { store: 'prefs', select: 'currency' }, value: { $event: true } }]
              }
            }
          },
          {
            id: 'table-node',
            part: 'order-table',
            bind: {
              rows: { derive: 'visible-orders' },
              currency: { context: 'shop', field: 'currency' }
            },
            on: { advance: 'advance-order' }
          },
          {
            id: 'summary-node',
            part: 'summary-badge',
            bind: { count: { store: 'orders', select: 'items.length' } }
          }
        ]
      }
    })
  )
  return root
}

describe('generated React component rerender isolation', () => {
  it('re-renders fewer times than handwritten baseline across 11 interactions and never re-renders filter node on orders mutation', async () => {
    /** Temporary generated project root. */
    const root = createOrdersRerenderProject()
    const outDir = join(root, '.generated')
    const project = await scanProject(root)
    const graph = buildGraph(project)
    expect(graph.problems).toEqual([])
    generate(project, graph, { outDir, dev: false }, reactTarget)

    writeFileSync(
      join(root, 'index.html'),
      `<!doctype html><html><body><div id="gen"></div><div id="hand"></div><script type="module" src="/main.tsx"></script></body></html>\n`
    )
    writeFileSync(
      join(root, 'main.tsx'),
      [
        `import { useState } from 'react'`,
        `import { createRoot } from 'react-dom/client'`,
        `import { Page_orders } from './.generated/pages/orders.tsx'`,
        `function HandFilter(props: { readonly status: string; readonly onPick: (s: string) => void; readonly onReset: () => void }) {`,
        `  const c = ((window as any).__handRenders ??= { filter: 0, currency: 0, table: 0, summary: 0 })`,
        `  c.filter += 1`,
        `  return <div><button data-testid="hand-f-open" onClick={() => props.onPick('open')}>Open</button><button data-testid="hand-f-paid" onClick={() => props.onPick('paid')}>Paid</button><button data-testid="hand-f-reset" onClick={props.onReset}>Reset</button></div>`,
        `}`,
        `function HandCurrency(props: { readonly currency: string; readonly onChange: (v: string) => void }) {`,
        `  const c = ((window as any).__handRenders ??= { filter: 0, currency: 0, table: 0, summary: 0 })`,
        `  c.currency += 1`,
        `  return <div><button data-testid="hand-c-eur" onClick={() => props.onChange('EUR')}>EUR</button><button data-testid="hand-c-usd" onClick={() => props.onChange('USD')}>USD</button></div>`,
        `}`,
        `function HandTable(props: { readonly rows: readonly any[]; readonly currency: string; readonly onAdvance: () => void }) {`,
        `  const c = ((window as any).__handRenders ??= { filter: 0, currency: 0, table: 0, summary: 0 })`,
        `  c.table += 1`,
        `  return <div><span>{props.rows.length}:{props.currency}</span><button data-testid="hand-advance" onClick={props.onAdvance}>Advance</button></div>`,
        `}`,
        `function HandSummary(props: { readonly count: number }) {`,
        `  const c = ((window as any).__handRenders ??= { filter: 0, currency: 0, table: 0, summary: 0 })`,
        `  c.summary += 1`,
        `  return <span>{props.count}</span>`,
        `}`,
        `function HandwrittenApp() {`,
        `  const [status, setStatus] = useState('all')`,
        `  const [currency, setCurrency] = useState('USD')`,
        `  const [items, setItems] = useState([{ id: '1', status: 'open', amount: 100 }, { id: '2', status: 'paid', amount: 200 }])`,
        `  const rows = status === 'all' ? items : items.filter((item) => item.status === status)`,
        `  return <div><HandFilter status={status} onPick={setStatus} onReset={() => setStatus('all')} /><HandCurrency currency={currency} onChange={setCurrency} /><HandTable rows={rows} currency={currency} onAdvance={() => setItems((prev) => prev.map((it, i) => i === 0 ? { ...it, status: 'shipped' } : it))} /><HandSummary count={items.length} /></div>`,
        `}`,
        `createRoot(document.getElementById('gen')!).render(<Page_orders />)`,
        `createRoot(document.getElementById('hand')!).render(<HandwrittenApp />)`,
        ''
      ].join('\n')
    )

    const vite = rootRequire('vite') as {
      readonly createServer: (config: Record<string, unknown>) => Promise<{
        listen: (port?: number) => Promise<void>
        close: () => Promise<void>
        resolvedUrls: { readonly local: readonly string[] } | null
      }>
    }
    const playwright = rootRequire('@playwright/test') as {
      readonly chromium: {
        launch: (opts: { readonly headless: boolean }) => Promise<{
          newPage: () => Promise<{
            goto: (url: string) => Promise<void>
            click: (sel: string) => Promise<void>
            evaluate: <T>(fn: () => T) => Promise<T>
            waitForFunction: (fn: () => boolean) => Promise<void>
          }>
          close: () => Promise<void>
        }>
      }
    }

    const server = await vite.createServer({
      root,
      logLevel: 'silent',
      server: { port: 0, strictPort: false, fs: { allow: [REPO_ROOT, root] } },
      resolve: {
        alias: buildTestViteAliases()
      }
    })
    const browser = await playwright.chromium.launch({ headless: true })
    try {
      await server.listen()
      const page = await browser.newPage()
      await page.goto(server.resolvedUrls!.local[0])
      await page.waitForFunction(() =>
        Boolean(document.querySelector('[data-testid="gen-advance"]'))
      )

      // Reset initial mount counts so we measure the 11 interactions cleanly.
      await page.evaluate(() => {
        const w = window as unknown as {
          __genRenders: Record<string, number>
          __handRenders: Record<string, number>
        }
        for (const k of Object.keys(w.__genRenders)) w.__genRenders[k] = 0
        for (const k of Object.keys(w.__handRenders)) w.__handRenders[k] = 0
      })

      /** 11 interactions: 5 filter changes, 4 currency switches, 1 reset, 1 advance status. */
      const sequence: readonly string[] = [
        'f-open',
        'f-paid',
        'f-open',
        'f-paid',
        'f-open',
        'c-eur',
        'c-usd',
        'c-eur',
        'c-usd',
        'f-reset'
      ]
      for (const action of sequence) {
        await page.click(`[data-testid="gen-${action}"]`)
        await page.click(`[data-testid="hand-${action}"]`)
      }

      /** Filter renders right before mutating `orders`. */
      const filterBeforeOrders = await page.evaluate(
        () => (window as unknown as { __genRenders: { filter: number } }).__genRenders.filter
      )

      // 11th interaction: mutate `orders` store.
      await page.click('[data-testid="gen-advance"]')
      await page.click('[data-testid="hand-advance"]')

      const counts = await page.evaluate(() => {
        const w = window as unknown as {
          __genRenders: { filter: number; currency: number; table: number; summary: number }
          __handRenders: { filter: number; currency: number; table: number; summary: number }
        }
        return { gen: w.__genRenders, hand: w.__handRenders }
      })

      /** Total component re-renders across the 11 interactions. */
      const genTotal =
        counts.gen.filter + counts.gen.currency + counts.gen.table + counts.gen.summary
      const handTotal =
        counts.hand.filter + counts.hand.currency + counts.hand.table + counts.hand.summary

      expect(genTotal).toBeLessThan(handTotal)
      // Mutating `orders` must NOT re-render the node bound only to `filters`.
      expect(counts.gen.filter).toBe(filterBeforeOrders)
    } finally {
      await browser.close()
      await server.close()
    }
  }, 30000)
})
