/**
 * The editor adds and changes HTTP operations of a resource with `set-resource-request`: a method,
 * an address and the parameters a call passes. The command writes the operation's function, marked
 * so a later change replaces it, and records the request under `requests`, the function under
 * `operations` and a read under `reads`. Address parameters (`:id`) fill the address; the others go
 * in the JSON body, or in the query of a GET or DELETE. A read takes no parameters. An operation
 * written by hand is not replaced, and a refused request leaves the file as it was.
 */
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { executeEditCommand } from '../src/index.ts'
import { readModuleSource } from '../src/static-read.ts'

/** Temp project root of the current test. */
let root = ''

/** Source of `resources/orders.ts` with one hand-written operation. */
const ORDERS = `import { defineResource } from '@migaia/part-host'

/** Lists orders from memory. */
export async function fetchOrders(): Promise<string[]> {
  return []
}

export default defineResource({ operations: { list: 'fetchOrders' }, reads: ['list'] })
`

/** Writes a project-relative file. */
function put(rel: string, text: string): void {
  mkdirSync(dirname(join(root, rel)), { recursive: true })
  writeFileSync(join(root, rel), text)
}

/** Text of the orders resource. */
function orders(): string {
  return readFileSync(join(root, 'resources/orders.ts'), 'utf8')
}

/** Config literal and exports of the orders resource. */
function facts() {
  /** Static facts of the module. */
  const read = readModuleSource('orders.ts', orders())
  return { config: read.define?.config ?? {}, exports: read.exports }
}

/** Runs `set-resource-request` on the orders resource. */
function request(payload: Readonly<Record<string, unknown>>) {
  return executeEditCommand(root, 'set-resource-request', { resource: 'orders', ...payload })
}

/** Code of the error `set-resource-request` throws for `payload`, or undefined. */
function refusal(payload: Readonly<Record<string, unknown>>): string | undefined {
  try {
    request(payload)
    return undefined
  } catch (error) {
    return (error as { code?: string }).code
  }
}

beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), 'resource-request-'))
  put('part.project.json', JSON.stringify({ org: 'demo', project: 'shop' }))
  put('resources/orders.ts', ORDERS)
})

afterEach(() => {
  rmSync(root, { recursive: true, force: true })
})

describe('set-resource-request', () => {
  it('adds a read with its function, request and read entry', () => {
    /** Edit result. */
    const result = request({ op: 'recent', method: 'GET', path: '/orders/recent', read: true })
    expect(result.previousValue).toBe(ORDERS)
    const { config, exports } = facts()
    expect(config.operations).toEqual({ list: 'fetchOrders', recent: 'recentRequest' })
    expect(config.reads).toEqual(['list', 'recent'])
    expect(config.requests).toEqual({ recent: { method: 'GET', path: '/orders/recent' } })
    expect(exports.has('recentRequest')).toBe(true)
    // The generated function names its context type, so the module imports it once.
    expect(
      orders().match(/import type \{ IResourceOpContext \} from '@migaia\/part-runtime'/g)
    ).toHaveLength(1)
    expect(orders()).toContain("opCtx.http.request('/orders/recent', { method: 'GET'")
  })

  it('fills address parameters and sends the others as the body or the query', () => {
    request({ op: 'setStatus', method: 'PATCH', path: '/orders/:id', params: ['status'] })
    expect(facts().config.requests).toEqual({
      setStatus: { method: 'PATCH', path: '/orders/:id', params: ['id', 'status'] }
    })
    expect(orders()).toContain('`/orders/${encodeURIComponent(String(args.id))}`')
    expect(orders()).toContain('body: JSON.stringify({ status: args.status })')
    request({ op: 'search', method: 'GET', path: '/orders', params: ['q'] })
    expect(orders()).toContain("new URLSearchParams({ q: String(args.q ?? '') })")
    expect(facts().config.reads).toEqual(['list'])
  })

  it('replaces the function of a request it wrote', () => {
    request({ op: 'remove', method: 'DELETE', path: '/orders/:id' })
    request({ op: 'remove', method: 'POST', path: '/orders/:id/cancel' })
    expect(orders().match(/export async function removeRequest/g)).toHaveLength(1)
    expect(orders()).toContain('/cancel')
    expect(facts().config.requests).toEqual({
      remove: { method: 'POST', path: '/orders/:id/cancel', params: ['id'] }
    })
  })

  it('refuses a hand-written operation, a read with parameters and bad input', () => {
    for (const payload of [
      { op: 'list', method: 'GET', path: '/orders', read: true },
      { op: 'one', method: 'GET', path: '/orders/:id', read: true },
      { op: 'one', method: 'FETCH', path: '/orders' },
      { op: 'one', method: 'GET', path: 'orders' },
      { op: 'one', method: 'GET', path: '/orders/${x}' },
      { op: 'one', method: 'POST', path: '/orders', params: ['a b'] },
      { op: 'One-op', method: 'GET', path: '/orders' }
    ]) {
      expect(refusal(payload), JSON.stringify(payload)).toBe('EDIT_INVALID_COMMAND')
    }
    expect(refusal({ resource: 'nope', op: 'one', method: 'GET', path: '/x' })).toBe(
      'EDIT_TARGET_NOT_FOUND'
    )
    expect(orders()).toBe(ORDERS)
  })
})
