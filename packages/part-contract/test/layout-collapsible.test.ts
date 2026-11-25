import { describe, expect, it } from 'vitest'
import { LayoutProp, validateDescriptor, type ILayoutProps, type IPartNode } from '../src/index.ts'
import { LayoutInvalidReason } from '../src/error-text.ts'
import { createRuleEngine, parseBlueprint } from '../src/index.ts'
import { builtinRules } from '../src/doctor/index.ts'
import { createTestCatalog } from './fixtures/catalog.ts'

/** Validates a layout part with the given regions. */
function layout(regions: unknown[]): unknown {
  return validateDescriptor({
    kind: 'part',
    id: 'shell@1',
    behavior: { layout: { direction: 'row', regions } }
  })
}

/** Main region shared by every sample. */
const MAIN = { name: 'stage', landmark: 'main' as const }

describe('collapsible regions', () => {
  it('accepts a labelled collapsible region', () => {
    expect(() =>
      layout([
        MAIN,
        { name: 'inspector', landmark: 'complementary', label: '属性', collapsible: true }
      ])
    ).not.toThrow()
  })

  it('rejects the four violations with the collapsible reason', () => {
    const cases = [
      { name: 'inspector', landmark: 'complementary', collapsible: true },
      {
        name: 'inspector',
        landmark: 'complementary',
        label: 'x',
        collapsible: true,
        collapseBelow: 900
      },
      { name: 'inspector', landmark: 'complementary', label: 'x', collapsible: 'yes' }
    ]
    for (const region of cases)
      expect(() => layout([MAIN, region])).toThrow(LayoutInvalidReason.collapsible)
    expect(() => layout([{ ...MAIN, label: 'x', collapsible: true }])).toThrow(
      LayoutInvalidReason.collapsible
    )
    expect(() => layout([MAIN, { name: 'side', landmark: 'navigation', scroll: 'no' }])).toThrow(
      LayoutInvalidReason.fieldType
    )
  })

  it('types the collapsed prop', () => {
    expect(LayoutProp.collapsed).toBe('collapsed')
    const props: ILayoutProps = { collapsed: { inspector: true } }
    expect(props.collapsed?.inspector).toBe(true)
  })

  it('checks props.collapsed keys and values', () => {
    const catalog = createTestCatalog([
      {
        kind: 'part',
        id: 'shell@1',
        behavior: {
          layout: {
            direction: 'row',
            regions: [
              MAIN,
              { name: 'inspector', landmark: 'complementary', label: 'x', collapsible: true }
            ]
          }
        }
      }
    ])
    const engine = createRuleEngine({ rules: builtinRules, catalog })
    const run = (collapsed: unknown) =>
      engine
        .run(
          'resolved',
          parseBlueprint({
            id: 'b',
            version: 1,
            root: { tag: 'shell@1', facets: { props: { collapsed } } } as IPartNode
          })
        )
        .map((i) => `${i.rule} ${i.path}`)
    expect(run({ inspector: true })).toEqual([])
    expect(run({ inspector: { $state: 'page.side' } })).toEqual([])
    expect(run({ stage: true })).toEqual(['layout.region-unknown collapsed/stage'])
    expect(run({ inspector: 1 })).toEqual(['layout.region-unknown collapsed/inspector'])
  })
})
