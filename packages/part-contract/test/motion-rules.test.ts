import { describe, expect, it } from 'vitest'
import { createRuleEngine, parseBlueprint, type IDescriptor, type IIssue } from '../src/index.ts'
import { motionRules } from '../src/doctor/index.ts'
import { createTestCatalog } from './fixtures/catalog.ts'

/** Catalog with one part and one motion preset `fade@1`. */
const catalog = createTestCatalog([
  { kind: 'part', id: 'box@1' },
  {
    kind: 'motion-preset',
    id: 'fade@1',
    keyframes: [{ opacity: 0 }, { opacity: 1 }]
  } as IDescriptor
])

/** Engine over the two motion rules only. */
const engine = createRuleEngine({ rules: motionRules, catalog })

/** Runs the motion rules on a root box with the given motion facet. */
function run(motion: unknown): readonly IIssue[] {
  return engine.run(
    'authored',
    parseBlueprint({ id: 'bp', version: 1, root: { tag: 'box@1', id: 'root', facets: { motion } } })
  )
}

/** Facet-qualified path of an issue, as `motion.<path>`. */
function where(issue: IIssue | undefined): string {
  return `${issue?.facet}.${issue?.path}`
}

describe('motion rules', () => {
  it('accepts a preset that exists', () => {
    expect(run({ enter: { preset: 'fade@1' } })).toEqual([])
  })

  it('reports a missing preset at motion.enter.preset', () => {
    const issues = run({ enter: { preset: 'nope@1' } })
    expect(issues).toHaveLength(1)
    expect(issues[0]?.rule).toBe('motion.preset-exists')
    expect(where(issues[0])).toBe('motion.enter.preset')
  })

  it('reports a null state value as a schema issue instead of throwing', () => {
    const issues = run({ state: { bind: { $state: 'page.on' }, values: { on: null } } })
    expect(issues.map((issue) => issue.rule)).toEqual(['motion.schema'])
  })

  it('reports a negative duration', () => {
    const issues = run({ enter: { preset: 'fade@1', duration: -1 } })
    expect(issues.map((issue) => issue.rule)).toEqual(['motion.schema'])
    expect(where(issues[0])).toBe('motion.enter.duration')
  })

  it('reports preset and keyframes together', () => {
    const issues = run({ enter: { preset: 'fade@1', keyframes: [{ opacity: 0 }] } })
    expect(issues.map((issue) => issue.rule)).toEqual(['motion.schema'])
  })

  it('reports a keyframe key that is not a CSS property, pointing at the key', () => {
    const issues = run({ enter: { keyframes: [{ opacity: 0 }, { onclick: 'x' }] } })
    expect(issues.map((issue) => issue.rule)).toEqual(['motion.schema'])
    expect(where(issues[0])).toBe('motion.enter.keyframes.1.onclick')
  })

  it('reports a trigger outside the six', () => {
    const issues = run({ focus: { preset: 'fade@1' } })
    expect(issues.map((issue) => issue.rule)).toEqual(['motion.schema'])
    expect(where(issues[0])).toBe('motion.focus')
  })

  it('accepts press, state with values, and stagger', () => {
    expect(
      run({
        press: { keyframes: [{ transform: 'scale(0.96)' }], duration: 120 },
        visible: { preset: 'fade@1', stagger: 40 },
        state: { bind: { $state: 'page.status' }, values: { done: { preset: 'fade@1' } } }
      })
    ).toEqual([])
  })
})
