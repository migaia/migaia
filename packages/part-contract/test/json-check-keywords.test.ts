import { describe, expect, it } from 'vitest'
import { checkJsonValue, createRuleEngine, parseBlueprint } from '../src/index.ts'
import { builtinRules } from '../src/doctor/index.ts'
import { createTestCatalog } from './fixtures/catalog.ts'

describe('string keywords', () => {
  it('counts code points for maxLength and minLength', () => {
    expect(checkJsonValue({ type: 'string', maxLength: 3 }, 'abcd')).toEqual({ path: '' })
    expect(checkJsonValue({ type: 'string', maxLength: 3 }, '上线前')).toBeUndefined()
    expect(checkJsonValue({ maxLength: 2 }, 'a😀')).toBeUndefined()
    expect(checkJsonValue({ minLength: 2 }, 'a')).toEqual({ path: '' })
  })

  it('matches pattern with the u flag and reports nested paths', () => {
    expect(checkJsonValue({ pattern: '^https://' }, 'http://x')).toEqual({ path: '' })
    expect(checkJsonValue({ pattern: '^https://' }, 'https://x')).toBeUndefined()
    const schema = {
      type: 'object',
      properties: { tags: { type: 'array', items: { maxLength: 2 } } }
    }
    expect(checkJsonValue(schema, { tags: ['ok', 'long'] })).toEqual({ path: 'tags.1' })
  })

  it('keeps events.source-options results for the visible@1 options schema', () => {
    const catalog = createTestCatalog([
      { kind: 'part', id: 'box@1' },
      { kind: 'effect', id: 'eff@1' },
      {
        kind: 'event-source',
        id: 'visible@1',
        event: 'visible',
        options: {
          type: 'object',
          properties: {
            threshold: { type: 'number', minimum: 0, maximum: 1 },
            rootMargin: { type: 'string' }
          },
          additionalProperties: false
        }
      } as never
    ])
    const engine = createRuleEngine({ rules: builtinRules, catalog })
    const run = (options: Record<string, unknown>) =>
      engine
        .run(
          'resolved',
          parseBlueprint({
            id: 'b',
            version: 1,
            root: { tag: 'box@1', facets: { events: { visible: { handler: 'eff@1', options } } } }
          })
        )
        .filter((issue) => issue.rule === 'events.source-options')
        .map((issue) => issue.path)
    expect(run({ threshold: 0.5, rootMargin: '10px' })).toEqual([])
    expect(run({ threshold: 2 })).toEqual(['visible.options.threshold'])
  })
})
