import { describe, expect, it } from 'vitest'
import { argRefs, isValueRef, validateDescriptor, valueRefKey } from '../src/index.ts'
import { rulesOf } from './fixtures/metadata.ts'

describe('derive references and descriptors', () => {
  it('accepts $derive args with every value reference and the $request, $value, $values keys', () => {
    expect(
      isValueRef({
        $derive: 'a@1',
        args: {
          list: { $resource: 'r@1', path: '' },
          tab: { $route: 'query.tab' },
          n: { $state: 'page.n' }
        },
        path: 'data'
      })
    ).toBe(true)
    expect(valueRefKey({ $request: 'bodyText' })).toBe('$request')
    expect(valueRefKey({ $value: '' })).toBe('$value')
    expect(valueRefKey({ $values: '0' })).toBe('$values')
    expect(isValueRef({ $derive: 'a@1', extra: 1 })).toBe(false)
  })

  it("collects the references inside a derive reference's args", () => {
    expect(
      argRefs({ x: { $derive: 'a@1', args: { n: { $state: 'page.n' } } } }, '').map(
        (found) => found.path
      )
    ).toEqual(['/x', '/x/args/n'])
  })

  it('checks async and cache fields of derive descriptors', () => {
    expect(() =>
      validateDescriptor({
        kind: 'derive',
        id: 'd@1',
        async: true,
        cache: { key: ['a'], ttl: 5 }
      } as never)
    ).not.toThrow()
    expect(() => validateDescriptor({ kind: 'derive', id: 'd@1', async: 'yes' } as never)).toThrow(
      expect.objectContaining({ code: 'DESCRIPTOR_INVALID' })
    )
    expect(() =>
      validateDescriptor({ kind: 'derive', id: 'd@1', cache: { ttl: -1 } } as never)
    ).toThrow(expect.objectContaining({ code: 'DESCRIPTOR_INVALID' }))
  })

  it('reports a bound derive whose catalog descriptor declares `async` as a non-boolean', () => {
    expect(
      rulesOf({ tag: 'box@1', facets: { props: { label: { $derive: 'bad-async@1' } } } })
    ).toEqual(['derive.async-declared'])
    expect(rulesOf({ tag: 'box@1', facets: { props: { label: { $derive: 'a@1' } } } })).toEqual([])
  })

  it('reports uncached async derives in bindings and snapshot paths that do not fit the derive', () => {
    expect(rulesOf({ tag: 'box@1', facets: { props: { label: { $derive: 'nonce@1' } } } })).toEqual(
      ['derive.uncached-binding']
    )
    expect(
      rulesOf({
        tag: 'box@1',
        facets: {
          events: { click: { handler: 'eff@1', args: { n: { $derive: 'nonce@1' } } } as never }
        }
      })
    ).toEqual([])
    expect(
      rulesOf({
        tag: 'box@1',
        facets: { props: { label: { $derive: 'a@1', path: 'data.total' } } }
      })
    ).toEqual(['derive.async-path'])
    expect(
      rulesOf({
        tag: 'box@1',
        facets: { props: { label: { $derive: 'remote-count@1', path: 'total' } } }
      })
    ).toEqual(['derive.async-path'])
    expect(
      rulesOf({
        tag: 'box@1',
        facets: { props: { label: { $derive: 'remote-count@1', path: 'data.total' } } }
      })
    ).toEqual([])
  })
})
