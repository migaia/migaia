/**
 * The orders example says "0 orders" and "No orders match" only about orders it has loaded. Before
 * the first load (first paint, a reload in a live preview) it shows neither, so a page that has
 * orders never flashes an empty list.
 */
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'
import { buildGraph, checkProject, scanProject } from '../src/index.ts'

/** Root of the orders example project. */
const ORDERS_APP = resolve(import.meta.dirname, '../../../examples/orders-app')

/** Parsed orders page. */
const PAGE = JSON.parse(readFileSync(resolve(ORDERS_APP, 'pages/orders.json'), 'utf8')) as unknown

/** Finds the node with `id` in a page tree. */
function findNode(node: unknown, id: string): Record<string, unknown> | undefined {
  if (node === null || typeof node !== 'object') return undefined
  const rec = node as Record<string, unknown>
  if (rec.id === id) return rec
  for (const value of Object.values(rec)) {
    const found = findNode(value, id)
    if (found !== undefined) return found
  }
  return undefined
}

/** Condition reading whether the orders store has loaded once. */
const LOADED = { store: 'orders', select: 'loaded' }

describe('orders example before its first load', () => {
  it('shows the order count and the empty text only once orders have loaded', async () => {
    expect(findNode(PAGE, 'stats')?.when).toEqual(LOADED)
    expect(findNode(PAGE, 'table-empty')?.when).toEqual({
      $and: [LOADED, { $not: { derive: 'visible-orders', select: 'length' } }]
    })
    /** The project still checks clean with the new store field. */
    const project = await scanProject(ORDERS_APP)
    expect(buildGraph(project).problems).toEqual([])
    expect(checkProject(project).filter((f) => f.level === 'error')).toEqual([])
  })
})
