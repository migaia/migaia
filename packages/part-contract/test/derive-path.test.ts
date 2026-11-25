import { describe, expect, it } from 'vitest'
import { collectDefinitions, descriptorView, valueRefPath, type IPartNode } from '../src/index.ts'
import { metadataDescriptors, rulesOf } from './fixtures/metadata.ts'

describe('derive path', () => {
  it('accepts paths on props, when and args', () => {
    expect(
      rulesOf({
        tag: 'box@1',
        facets: { props: { label: { $derive: 'wb.invite-view@1', path: 'title' } } }
      })
    ).toEqual([])
    expect(
      rulesOf({
        tag: 'box@1',
        when: { $derive: 'wb.invite-view@1', path: 'status.pending' }
      } as IPartNode)
    ).toEqual([])
    expect(
      rulesOf({
        tag: 'box@1',
        facets: {
          events: {
            click: {
              handler: 'eff@1',
              args: { id: { $derive: 'a@1', path: 'items.0.id' } }
            } as never
          }
        }
      })
    ).toEqual([])
    expect(valueRefPath({ $derive: 'a@1', path: 'items.0.id' })).toBe('items.0.id')
    expect(valueRefPath({ $derive: 'a@1' })).toBe('')
  })

  it('reports malformed paths and paths on motion state bindings', () => {
    for (const path of ['', 'a..b', 1])
      expect(
        rulesOf({
          tag: 'box@1',
          facets: { props: { label: { $derive: 'a@1', path } } }
        } as IPartNode)
      ).toEqual(['binding.derive-path'])
    expect(
      rulesOf({
        tag: 'box@1',
        facets: { motion: { state: { bind: { $derive: 'x@1', path: 'open' } } } }
      } as IPartNode)
    ).toContain('binding.derive-path')
  })

  it('locates derive references the same with or without a path', () => {
    const catalog = descriptorView(metadataDescriptors)
    const refs = (value: unknown) =>
      collectDefinitions(
        [{ id: 'b', version: 1, root: { tag: 'box@1', facets: { props: { label: value } } } }],
        catalog,
        { located: true }
      ).filter((ref) => ref.kind === 'derive')
    expect(refs({ $derive: 'a@1', path: 'x' })).toEqual(refs({ $derive: 'a@1' }))
  })
})
