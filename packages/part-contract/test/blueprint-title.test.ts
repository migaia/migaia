import { describe, expect, it } from 'vitest'
import * as main from '../src/index.ts'
import { builtinRules } from '../src/doctor/index.ts'
import { rulesOf } from './fixtures/metadata.ts'

describe('blueprint title', () => {
  it('accepts literal and derive titles and reports bad ones', () => {
    expect(rulesOf({ tag: 'box@1' }, { title: 'Orders' })).toEqual([])
    expect(rulesOf({ tag: 'box@1' }, { title: { $derive: 'a@1' } })).toEqual([])
    expect(rulesOf({ tag: 'box@1' }, { title: 'x'.repeat(201) })).toEqual(['blueprint.title'])
    expect(rulesOf({ tag: 'box@1' }, { title: 3 })).toEqual(['blueprint.title'])
  })

  it('leaves route entries to the router plugin', () => {
    expect('ROUTE_ENTRY_JSON_SCHEMA' in main).toBe(false)
    expect(builtinRules.map((rule) => rule.id)).not.toContain('route.entry')
    expect(typeof main.isSafeInternalPath).toBe('function')
  })
})
