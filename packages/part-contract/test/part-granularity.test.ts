import { describe, expect, it } from 'vitest'
import * as main from '../src/index.ts'
import {
  createRuleEngine,
  parseBlueprint,
  PART_PROPS_LIMIT,
  validateDescriptor,
  type IDescriptor
} from '../src/index.ts'
import { PartContractErrorText } from '../src/error-text.ts'
import { builtinRules } from '../src/doctor/index.ts'
import { createTestCatalog } from './fixtures/catalog.ts'

/** Part descriptor with `count` top-level props. */
const wide = (count: number): IDescriptor => ({
  kind: 'part',
  id: `w${count}@1`,
  args: {
    type: 'object',
    properties: Object.fromEntries(Array.from({ length: count }, (_, i) => [`p${i}`, {}]))
  }
})

describe('part granularity', () => {
  it('accepts parts without command or resource dependencies', () => {
    const plain = { kind: 'part', id: 'button@1' }
    expect(validateDescriptor(plain)).toBe(plain)
    expect(() =>
      validateDescriptor({ kind: 'part', id: 'table@1', behavior: { resource: { prop: 'data' } } })
    ).not.toThrow()
    expect(() => validateDescriptor({ kind: 'effect', id: 'e@1', reads: ['page.x'] })).not.toThrow()
  })

  it('rejects parts declaring reads, writes or command meta', () => {
    for (const extra of [
      { reads: ['page.x'] },
      { writes: ['page.x'] },
      { meta: { 'part.command': { name: 'x' } } }
    ])
      expect(() => validateDescriptor({ kind: 'part', id: 'p@1', ...extra })).toThrow(
        PartContractErrorText.partDependency('p@1')
      )
    expect('PartComposition' in main || 'CompositionInvalidReason' in main).toBe(false)
    // @ts-expect-error descriptors have no composition field
    const composition: IDescriptor['composition'] = undefined
    // @ts-expect-error descriptors have no renders field
    const renders: IDescriptor['renders'] = undefined
    expect([composition, renders]).toEqual([undefined, undefined])
  })

  it('reports more than 24 top-level props', () => {
    expect(PART_PROPS_LIMIT).toBe(24)
    const engine = createRuleEngine({
      rules: builtinRules,
      catalog: createTestCatalog([wide(24), wide(25)])
    })
    const rules = (tag: string) =>
      engine
        .run('resolved', parseBlueprint({ id: 'b', version: 1, root: { tag } }))
        .map((i) => `${i.rule} ${i.severity}`)
    expect(rules('w24@1')).toEqual([])
    expect(rules('w25@1')).toEqual(['part.props-size error'])
    const ids = builtinRules.map((rule) => rule.id)
    expect(ids).toContain('part.props-size')
    expect(ids).not.toContain('part.composition-missing')
    expect(ids).not.toContain('part.renders-unknown')
    const children = Array.from({ length: 10000 }, () => ({ tag: 'w25@1' }))
    const start = performance.now()
    expect(
      engine.run(
        'resolved',
        parseBlueprint({ id: 'b', version: 1, root: { tag: 'w24@1', children } })
      )
    ).toHaveLength(10000)
    expect(performance.now() - start).toBeLessThan(3000)
  })
})
