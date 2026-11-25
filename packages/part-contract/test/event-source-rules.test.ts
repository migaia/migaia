import { describe, expect, it } from 'vitest'
import { createRuleEngine, parseBlueprint, type IDescriptor, type IIssue } from '../src/index.ts'
import { behaviorRules } from '../src/doctor/index.ts'
import { createTestCatalog } from './fixtures/catalog.ts'

/** Catalog with one part and the `visible@1` event source (threshold 0..1). */
const catalog = createTestCatalog([
  { kind: 'part', id: 'box@1' },
  { kind: 'effect', id: 'eff@1' },
  {
    kind: 'event-source',
    id: 'visible@1',
    event: 'visible',
    options: {
      type: 'object',
      properties: { threshold: { type: 'number', minimum: 0, maximum: 1 } },
      additionalProperties: false
    }
  } as IDescriptor
])

/** Engine over the event rules. */
const engine = createRuleEngine({ rules: behaviorRules, catalog })

/** Runs the rules on a root box with one subscription. */
function run(events: Record<string, unknown>): readonly IIssue[] {
  return engine.run(
    'authored',
    parseBlueprint({ id: 'bp', version: 1, root: { tag: 'box@1', id: 'root', facets: { events } } })
  )
}

/** Rule ids of the issues. */
function rules(issues: readonly IIssue[]): readonly string[] {
  return issues.map((issue) => issue.rule)
}

describe('events.source-options', () => {
  it('accepts options matching the source schema', () => {
    expect(run({ visible: { handler: 'eff@1', options: { threshold: 0.5 } } })).toEqual([])
  })

  it('rejects options outside the source schema', () => {
    const issues = run({ visible: { handler: 'eff@1', options: { threshold: 2 } } })
    expect(rules(issues)).toEqual(['events.source-options'])
    expect(issues[0]?.path).toBe('visible.options.threshold')
  })

  it('rejects options on an event without a source', () => {
    expect(rules(run({ click: { handler: 'eff@1', options: { threshold: 0.5 } } }))).toEqual([
      'events.source-options'
    ])
  })

  it('keeps plain DOM subscriptions without options valid', () => {
    expect(run({ click: { handler: 'eff@1' } })).toEqual([])
  })

  it('treats an event-source event as declared', () => {
    expect(rules(run({ visible: { handler: 'eff@1' } }))).toEqual([])
    expect(rules(run({ vanished: { handler: 'eff@1' } }))).toEqual(['event.declared'])
  })
})
