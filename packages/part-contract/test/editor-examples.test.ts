import { describe, expect, it } from 'vitest'
import { validateDescriptor } from '../src/index.ts'

/** Error thrown by a call. */
function thrown(run: () => unknown): { code?: string; message: string } {
  try {
    run()
  } catch (error) {
    return error as { code?: string; message: string }
  }
  throw new Error('expected a throw')
}

/** Validates a button part with a required string `label` and the given examples. */
function button(examples: unknown): unknown {
  return validateDescriptor({
    kind: 'part',
    id: 'button@1',
    args: { type: 'object', properties: { label: { type: 'string' } }, required: ['label'] },
    editor: { examples }
  })
}

describe('descriptor examples', () => {
  it('accepts a matching part example', () => {
    expect(() =>
      button([{ title: 'OK', node: { tag: 'button@1', facets: { props: { label: 'OK' } } } }])
    ).not.toThrow()
  })

  it('rejects a wrong tag and props that fail args', () => {
    expect(thrown(() => button([{ title: 'x', node: { tag: 'link@1' } }])).code).toBe(
      'DESCRIPTOR_INVALID'
    )
    const error = thrown(() =>
      button([{ title: 'x', node: { tag: 'button@1', facets: { props: { label: 1 } } } }])
    )
    expect(error.code).toBe('DESCRIPTOR_INVALID')
    expect(error.message).toContain('0')
    expect(error.message).toContain('label')
  })

  it('checks fragment tags and node/usage per kind', () => {
    expect(
      thrown(() =>
        validateDescriptor({
          kind: 'fragment',
          id: 'hero@1',
          fragment: { node: { tag: 'box@1' } },
          editor: { examples: [{ title: 'x', node: { tag: 'other@1' } }] }
        })
      ).code
    ).toBe('DESCRIPTOR_INVALID')
    expect(() =>
      validateDescriptor({
        kind: 'effect',
        id: 'save@1',
        editor: { examples: [{ title: 'x', usage: { handler: 'save@1' } }] }
      })
    ).not.toThrow()
    expect(
      thrown(() =>
        validateDescriptor({
          kind: 'effect',
          id: 'save@1',
          editor: { examples: [{ title: 'x', node: { tag: 'save@1' } }] }
        })
      ).code
    ).toBe('DESCRIPTOR_INVALID')
  })

  it('limits the example count and title length', () => {
    const many = Array.from({ length: 17 }, () => ({
      title: 't',
      node: { tag: 'button@1', facets: { props: { label: 'a' } } }
    }))
    expect(thrown(() => button(many)).code).toBe('DESCRIPTOR_INVALID')
    expect(
      thrown(() =>
        button([
          { title: 'x'.repeat(121), node: { tag: 'button@1', facets: { props: { label: 'a' } } } }
        ])
      ).code
    ).toBe('DESCRIPTOR_INVALID')
  })
})
