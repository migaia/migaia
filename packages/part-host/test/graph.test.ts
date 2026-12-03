import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import {
  buildGraph,
  queryContext,
  queryEvent,
  queryImpact,
  queryNode,
  queryOverview,
  queryResource,
  queryStore,
  queryTrace,
  scanProject
} from '../src/index.ts'

/** Example project directory used to verify graph queries on real metadata. */
const EXAMPLE = resolve(import.meta.dirname, '../../../examples/product-admin')
/** Demo orders-app project directory used to verify localized material titles end-to-end. */
const ORDERS_APP = resolve(import.meta.dirname, '../../../examples/orders-app')

/** Temporary directories removed after each test. */
const temps: string[] = []

afterEach(() => {
  for (const dir of temps.splice(0)) rmSync(dir, { recursive: true, force: true })
})

/** Creates an orders-shop project with two derives, two writers, and a shop context. */
function createOrdersShopFixture(): string {
  /** Temporary project root. */
  const root = mkdtempSync(join(tmpdir(), 'tianshu-graph-'))
  temps.push(root)
  mkdirSync(join(root, 'stores'), { recursive: true })
  mkdirSync(join(root, 'derives'), { recursive: true })
  mkdirSync(join(root, 'effects'), { recursive: true })
  mkdirSync(join(root, 'contexts'), { recursive: true })
  mkdirSync(join(root, 'resources'), { recursive: true })
  mkdirSync(join(root, 'parts', 'box'), { recursive: true })
  mkdirSync(join(root, 'parts', 'table'), { recursive: true })
  mkdirSync(join(root, 'parts', 'badge'), { recursive: true })
  mkdirSync(join(root, 'pages'), { recursive: true })

  writeFileSync(join(root, 'part.project.json'), JSON.stringify({ org: 'acme', project: 'orders' }))
  writeFileSync(
    join(root, 'stores', 'orders.ts'),
    `import { defineStore } from '@migaia/part-host'\nexport default defineStore({ initial: 'initial' })\nexport const initial = { items: [], filter: 'all' }\n`
  )
  writeFileSync(
    join(root, 'stores', 'prefs.ts'),
    `import { defineStore } from '@migaia/part-host'\nexport default defineStore({ initial: 'initial' })\nexport const initial = { currency: 'USD' }\n`
  )
  writeFileSync(
    join(root, 'resources', 'orders-api.ts'),
    `import { defineResource } from '@migaia/part-host'\nexport default defineResource({ operations: { list: 'listOrders' }, reads: ['list'] })\nexport async function listOrders() { return [] }\n`
  )
  writeFileSync(
    join(root, 'derives', 'visible-orders.ts'),
    `import { defineDerive } from '@migaia/part-host'\nexport default defineDerive({ reads: ['orders.items', 'orders.filter'], compute: 'computeVisible' })\nexport function computeVisible(deps: any) { return deps.orders.items }\n`
  )
  writeFileSync(
    join(root, 'derives', 'order-totals.ts'),
    `import { defineDerive } from '@migaia/part-host'\nexport default defineDerive({ reads: ['orders.items'], compute: 'computeTotals' })\nexport function computeTotals(deps: any) { return deps.orders.items.length }\n`
  )
  writeFileSync(
    join(root, 'effects', 'load-orders.ts'),
    `import { defineEffect } from '@migaia/part-host'\nexport default defineEffect({ run: 'runLoadOrders', reads: [], writes: ['orders'], resources: ['orders-api'] })\nexport async function runLoadOrders(ctx: any) { const items = await ctx.resources['orders-api'].list(); ctx.stores.orders.setField('items', items) }\n`
  )
  writeFileSync(
    join(root, 'effects', 'advance-order.ts'),
    `import { defineEffect } from '@migaia/part-host'\nexport default defineEffect({ run: 'runAdvanceOrder', reads: ['orders'], writes: ['orders'], resources: [] })\nexport function runAdvanceOrder(ctx: any) { ctx.stores.orders.setField('items', ctx.stores.orders.get().items) }\n`
  )
  writeFileSync(
    join(root, 'contexts', 'shop.ts'),
    `import { defineContext } from '@migaia/part-host'\nexport default defineContext({ fields: { currency: { store: 'prefs', select: 'currency' } } })\n`
  )
  writeFileSync(
    join(root, 'parts', 'box', 'index.tsx'),
    `import { definePart } from '@migaia/part-host'\nexport default definePart({ component: 'Box', props: {}, events: [], container: true })\nexport function Box(props: any) { return props.children ?? null }\n`
  )
  writeFileSync(
    join(root, 'parts', 'table', 'index.tsx'),
    `import { definePart } from '@migaia/part-host'\nexport default definePart({ component: 'OrderTable', props: { rows: 'array', currency: 'string' }, events: ['advance'] })\nexport function OrderTable() { return null }\n`
  )
  writeFileSync(
    join(root, 'parts', 'badge', 'index.tsx'),
    `import { definePart } from '@migaia/part-host'\nexport default definePart({ component: 'SummaryBadge', props: { count: 'number' }, events: [] })\nexport function SummaryBadge() { return null }\n`
  )
  writeFileSync(
    join(root, 'pages', 'orders.json'),
    JSON.stringify({
      id: 'orders',
      route: '/orders',
      onMount: 'load-orders',
      root: {
        id: 'shell',
        part: 'box',
        context: 'shop',
        children: [
          {
            id: 'table',
            part: 'table',
            bind: {
              rows: { derive: 'visible-orders' },
              currency: { context: 'shop', field: 'currency' }
            },
            on: { advance: 'advance-order' }
          },
          {
            id: 'summary',
            part: 'badge',
            bind: { count: { derive: 'order-totals' } }
          }
        ]
      }
    })
  )
  return root
}

describe('relationship graph queries', () => {
  it('lists derive readers, downstream nodes, writers with mount and event triggers, event material, and context provider/consumers', async () => {
    /** Temporary orders-shop fixture root. */
    const root = createOrdersShopFixture()
    /** Scanned fixture project. */
    const project = await scanProject(root)
    /** Relationship graph. */
    const graph = buildGraph(project)
    expect(graph.problems).toEqual([])

    /** Store query for `orders`. */
    const ordersInfo = queryStore(graph, 'orders')
    /** Direct derive readers of `orders`. */
    const deriveReaders = new Set(
      ordersInfo.readers.filter((e) => e.from.startsWith('derive:')).map((e) => e.from)
    )
    expect(deriveReaders).toEqual(new Set(['derive:visible-orders', 'derive:order-totals']))

    /** Indirect page node readers subscribed through those derives. */
    const indirectNodes = new Set(
      ordersInfo.readers.filter((e) => 'via' in e && e.from.startsWith('node:')).map((e) => e.from)
    )
    expect(indirectNodes).toEqual(new Set(['node:orders/table', 'node:orders/summary']))

    /** Writers of `orders` and their trigger sources. */
    const writerIds = new Set(ordersInfo.writers.map((w) => w.effect))
    expect(writerIds).toEqual(new Set(['effect:load-orders', 'effect:advance-order']))
    const mountWriter = ordersInfo.writers.find((w) => w.effect === 'effect:load-orders')
    expect(
      mountWriter?.triggeredBy.some((e) => e.type === 'on-mount' && e.from === 'page:orders')
    ).toBe(true)
    const advanceWriter = ordersInfo.writers.find((w) => w.effect === 'effect:advance-order')
    expect(
      advanceWriter?.triggeredBy.some(
        (e) => e.type === 'handled-by' && e.from === 'node:orders/table' && e.label === 'advance'
      )
    ).toBe(true)

    /** Event query for `orders/table.advance`. */
    const eventInfo = queryEvent(graph, 'orders', 'table', 'advance')
    expect(eventInfo?.effects).toHaveLength(1)
    expect(eventInfo?.effects[0]?.effect).toMatchObject({
      id: 'advance-order',
      path: 'effects/advance-order.ts',
      material: 'runAdvanceOrder'
    })

    /** Context query for `shop`. */
    const ctxInfo = queryContext(graph, 'shop')
    expect(ctxInfo.providers.map((p) => p.key)).toEqual(['node:orders/shell'])
    expect(ctxInfo.fields.map((f) => f.label)).toEqual(['currency'])
    expect(ctxInfo.consumers.map((c) => c.from)).toEqual(['node:orders/table'])

    /** Resource query for `orders-api`. */
    const resInfo = queryResource(graph, 'orders-api')
    expect(resInfo?.effects.map((e) => e.effect.key)).toEqual(['effect:load-orders'])
  })

  it('answers store, event, and context queries on the product-admin example project', async () => {
    /** Scanned product-admin project. */
    const project = await scanProject(EXAMPLE)
    /** Relationship graph. */
    const graph = buildGraph(project)
    expect(graph.problems).toEqual([])

    /** Context query for `operator-prefs`. */
    const prefs = queryContext(graph, 'operator-prefs')
    expect(prefs.providers.length).toBeGreaterThan(0)
    expect(prefs.fields.length).toBeGreaterThan(0)
    expect(prefs.consumers.length).toBeGreaterThan(0)

    /** Event query for `orders/btn-advance-locked-order.press`. */
    const advanceEvt = queryEvent(graph, 'orders', 'btn-advance-locked-order', 'press')
    expect(advanceEvt?.effects[0]?.effect).toMatchObject({
      path: 'effects/order-actions.ts',
      material: expect.any(String)
    })
  })

  it('propagates localized material titles and descriptions through buildGraph and every query API on orders-app', async () => {
    /** Scanned Demo orders-app project. */
    const project = await scanProject(ORDERS_APP)
    /** Relationship graph built from Demo orders-app. */
    const graph = buildGraph(project)
    expect(graph.problems).toEqual([])

    /**
     * Every Demo store, derive, resource, effect, model, and context carries zh/en title in graph
     * nodes.
     */
    const materialKinds = new Set(['store', 'derive', 'resource', 'effect', 'model', 'context'])
    const materialNodes = graph.nodes.filter((n) => materialKinds.has(n.kind))
    expect(materialNodes.length).toBe(26)
    for (const node of materialNodes) {
      expect(node.title).toEqual({
        zh: expect.any(String),
        en: expect.any(String)
      })
    }

    /** `queryOverview` points carry localized titles and descriptions. */
    const overview = queryOverview(graph)
    const filtersPoint = overview.points.store?.find((p) => p.id === 'filters')
    expect(filtersPoint?.title).toEqual({ zh: '筛选条件', en: 'Order Filters' })
    expect(filtersPoint?.description).toBeDefined()

    /** `queryStore`, `queryResource`, `queryContext` carry localized titles. */
    expect(queryStore(graph, 'filters').node).toMatchObject({
      id: 'filters',
      title: { zh: '筛选条件', en: 'Order Filters' }
    })
    expect(queryResource(graph, 'order-list')?.resource).toMatchObject({
      id: 'order-list',
      title: { zh: '订单服务接口', en: 'Orders API' }
    })
    expect(queryContext(graph, 'shop').context).toMatchObject({
      id: 'shop',
      title: { zh: '商店上下文', en: 'Shop Context' }
    })

    /** `queryNode`, `queryTrace`, and `queryImpact` carry localized titles on referenced materials. */
    const filterNode = queryNode(graph, 'orders', 'filter')
    expect(filterNode?.reads.some((r) => 'title' in r.target && r.target.id === 'filters')).toBe(
      true
    )
    const trace = queryTrace(graph, 'orders', 'filter', 'change')
    expect(trace?.mutatedStores[0]).toMatchObject({
      id: 'filters',
      title: { zh: '筛选条件', en: 'Order Filters' }
    })
    expect(trace?.affectedDerives[0]).toMatchObject({
      id: 'visible-orders',
      title: { zh: '筛选后订单列表', en: 'Filtered Orders' }
    })
    const impact = queryImpact(graph, 'store:filters')
    expect(impact?.target).toMatchObject({
      id: 'filters',
      title: { zh: '筛选条件', en: 'Order Filters' }
    })
    expect(impact?.direct.some((d) => 'title' in d.unit && d.unit.id === 'visible-orders')).toBe(
      true
    )
  })
})
