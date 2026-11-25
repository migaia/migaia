import { describe, expect, it } from 'vitest'
import {
  BuiltinKind,
  CATEGORY_DROP_TARGETS,
  FacetName,
  MaterialCategory,
  NodeLayer,
  validateDescriptor,
  type IPartFacets
} from '../src/index.ts'

describe('editor constant tables', () => {
  it('maps every category to its documented drop targets', () => {
    expect(Object.keys(CATEGORY_DROP_TARGETS)).toEqual(Object.values(MaterialCategory))
    expect(CATEGORY_DROP_TARGETS).toEqual({
      layout: ['root', 'node'],
      component: ['node'],
      chart: ['node'],
      graphics: ['node'],
      fragment: ['node'],
      resource: ['prop-binding'],
      model: [],
      derive: ['prop-binding'],
      effect: ['event-handler'],
      enhancer: [],
      'event-source': ['event-subscription'],
      modifier: ['modifier'],
      motion: ['motion-trigger'],
      state: ['prop-binding'],
      asset: ['asset-prop'],
      rule: [],
      blueprint: []
    })
  })

  it('lists twelve built-in kinds that validate without a kind table', () => {
    expect(Object.values(BuiltinKind)).toEqual([
      'part',
      'enhancer',
      'derive',
      'resource',
      'effect',
      'rule',
      'modifier',
      'fragment',
      'model',
      'hook',
      'reducer',
      'messages'
    ])
    for (const kind of ['part', 'enhancer', 'derive', 'resource', 'effect', 'rule'])
      expect(() => validateDescriptor({ kind, id: 'x@1' })).not.toThrow()
    expect(() => validateDescriptor({ kind: 'mystery', id: 'x@1' })).toThrow(/mystery/)
  })

  it('has eight facet names and ten node layers', () => {
    expect(Object.values(FacetName)).toHaveLength(8)
    expect(Object.values(NodeLayer)).toEqual([
      ...Object.values(FacetName),
      'template',
      'hooks',
      'boundary'
    ])
    const facets: Record<keyof IPartFacets, string> = FacetName
    expect(facets.props).toBe('props')
    // @ts-expect-error a facet name missing from IPartFacets is a type error
    const extra: Record<keyof IPartFacets | 'extra', string> = FacetName
    expect(extra).toBe(FacetName)
  })
})
