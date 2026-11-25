import { describe, expect, it } from 'vitest'
import { MaterialCategory, materialCategoryOf, validateDescriptor } from '../src/index.ts'

/** Error code thrown by a call, or undefined. */
function codeOf(run: () => unknown): string | undefined {
  try {
    run()
  } catch (error) {
    return (error as { code?: string }).code
  }
  return undefined
}

/** Layout behaviour group used by the layout part sample. */
const LAYOUT = { direction: 'row', regions: [{ name: 'main', landmark: 'main' }] }

describe('materialCategoryOf', () => {
  it('derives the category of each descriptor kind', () => {
    expect(
      materialCategoryOf({ kind: 'part', id: 'shell@1', behavior: { layout: LAYOUT } } as never)
    ).toBe('layout')
    expect(materialCategoryOf({ kind: 'part', id: 'btn@1' })).toBe('component')
    expect(materialCategoryOf({ kind: 'part', id: 'pie@1', editor: { category: 'chart' } })).toBe(
      'chart'
    )
    expect(materialCategoryOf({ kind: 'motion-preset', id: 'pop@1' })).toBe('motion')
    expect(materialCategoryOf({ kind: 'event-source', id: 'visible@1' })).toBe('event-source')
    expect(materialCategoryOf({ kind: 'rule', id: 'r@1' })).toBe('rule')
    expect(materialCategoryOf({ kind: 'mystery', id: 'm@1' })).toBeUndefined()
  })
})

describe('category compatibility', () => {
  it('checks editor.category against the kind', () => {
    expect(
      codeOf(() => validateDescriptor({ kind: 'part', id: 'a@1', editor: { category: 'effect' } }))
    ).toBe('DESCRIPTOR_INVALID')
    expect(
      codeOf(() =>
        validateDescriptor({ kind: 'effect', id: 'a@1', editor: { category: 'effect' } })
      )
    ).toBeUndefined()
    for (const category of ['state', 'blueprint', 'asset'])
      expect(
        codeOf(() => validateDescriptor({ kind: 'effect', id: 'a@1', editor: { category } }))
      ).toBe('DESCRIPTOR_INVALID')
    expect(
      codeOf(() => validateDescriptor({ kind: 'rule', id: 'a@1', editor: { category: 'rule' } }))
    ).toBeUndefined()
    expect(
      codeOf(() => validateDescriptor({ kind: 'part', id: 'a@1', editor: { category: 'rule' } }))
    ).toBe('DESCRIPTOR_INVALID')
  })

  it('has exactly the seventeen documented categories', () => {
    expect(Object.values(MaterialCategory)).toEqual([
      'layout',
      'component',
      'chart',
      'graphics',
      'fragment',
      'resource',
      'model',
      'derive',
      'effect',
      'enhancer',
      'event-source',
      'modifier',
      'motion',
      'state',
      'asset',
      'rule',
      'blueprint'
    ])
  })
})
