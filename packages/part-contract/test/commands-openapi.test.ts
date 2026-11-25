import { describe, expect, it } from 'vitest'
import { findExternalRefs } from '../src/index.ts'
import { Commands } from '../src/commands/index.ts'
import { K, NOTE } from './fixtures/command-examples.ts'

/** True when material.create accepts the value. */
const ok = (value: unknown) =>
  (Commands['material.create'].input['~standard'].validate(value) as { issues?: unknown })
    .issues === undefined
/** Common fields of material.create. */
const base = { idempotencyKey: K, scope: { level: 'tenant', id: 'acme' }, note: NOTE }
/** A valid OpenAPI import. */
const openapi = {
  document: '{}',
  format: 'json',
  operations: ['listOrders'],
  id: 't-acme.orders@1'
}

describe('OpenAPI import input', () => {
  it('takes exactly one of descriptor and openapi', () => {
    expect(ok({ ...base, descriptor: { kind: 'resource', id: 't-acme.x@1' } })).toBe(true)
    expect(ok({ ...base, openapi })).toBe(true)
    expect(ok({ ...base, openapi, descriptor: { kind: 'resource', id: 'x@1' } })).toBe(false)
    expect(ok(base)).toBe(false)
    expect(ok({ ...base, openapi: { ...openapi, url: 'https://x' } })).toBe(false)
    expect(ok({ ...base, openapi: { ...openapi, format: 'xml' } })).toBe(false)
    expect(ok({ ...base, openapi: { ...openapi, operations: [] } })).toBe(false)
    expect(
      ok({
        ...base,
        openapi: { ...openapi, operations: Array.from({ length: 65 }, (_, i) => `op${i}`) }
      })
    ).toBe(false)
  })

  it('finds external references linearly', () => {
    const doc = {
      a: { $ref: '#/components/schemas/A' },
      b: [{ $ref: 'https://x/a.json' }],
      c: { d: { $ref: 'other.yaml#/B' } }
    }
    expect(findExternalRefs(doc)).toEqual(['/b/0/$ref', '/c/d/$ref'])
    expect(findExternalRefs({ a: { $ref: '#/x' } })).toEqual([])
    const big = { items: Array.from({ length: 100000 }, (_, i) => ({ n: i })) }
    const start = performance.now()
    expect(findExternalRefs(big)).toEqual([])
    expect(performance.now() - start).toBeLessThan(1000)
  })
})
