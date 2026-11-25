import { describe, expect, it } from 'vitest'
import { validateDescriptor, type IDescriptor } from '../src/index.ts'

/** Validates a part descriptor carrying the given editor hints and optional extra fields. */
function check(editor: unknown, extra: Record<string, unknown> = {}): IDescriptor {
  return validateDescriptor({ kind: 'part', id: 'card@1', editor, ...extra })
}

/** Error thrown by a call, for code and message assertions. */
function thrown(run: () => unknown): { code?: string; message: string; cause?: unknown } {
  try {
    run()
  } catch (error) {
    return error as { code?: string; message: string; cause?: unknown }
  }
  throw new Error('expected a throw')
}

/** Editor hints using all thirteen keys with valid shapes. */
const FULL = {
  variants: { size: ['sm', 'lg'] },
  order: ['title'],
  defaults: { title: 'Hi' },
  result: { type: 'object' },
  commands: { refresh: { permission: 'read' } },
  category: 'component',
  subcategory: 'cards',
  icon: 'card-1',
  keywords: ['card', 'panel'],
  examples: [{ title: 'Basic', node: { tag: 'card@1' } }],
  controls: { title: { control: 'text' } },
  drop: { root: 'never', parents: ['grid'], slots: ['main'], children: false },
  preview: { tag: 'card@1' }
}

describe('editor hints', () => {
  it('accepts all thirteen keys and the existing variants/defaults form', () => {
    expect(check(FULL).editor).toBe(FULL)
    expect(() => check({ variants: { tone: ['a'] }, defaults: { tone: 'a' } })).not.toThrow()
  })

  it('rejects unknown keys, non-objects and malformed values', () => {
    const error = thrown(() => check({ ...FULL, foo: 1 }))
    expect(error.code).toBe('DESCRIPTOR_INVALID')
    expect(error.message).toContain('foo')
    expect(thrown(() => check([])).code).toBe('DESCRIPTOR_INVALID')
    expect(thrown(() => check({ icon: 'Bad Icon' })).code).toBe('DESCRIPTOR_INVALID')
    const keywords = Array.from({ length: 17 }, (_, index) => `k${index}`)
    expect(thrown(() => check({ keywords })).code).toBe('DESCRIPTOR_INVALID')
    expect(thrown(() => check({ drop: { root: 'sometimes' } })).code).toBe('DESCRIPTOR_INVALID')
    expect(thrown(() => check({ drop: { children: 'no' } })).code).toBe('DESCRIPTOR_INVALID')
  })
})

describe('editor controls and preview', () => {
  const args = { type: 'object', properties: { title: { type: 'string' } } }

  it('checks control paths against args.properties', () => {
    expect(() => check({ controls: { title: { control: 'text' } } }, { args })).not.toThrow()
    expect(() => check({ controls: { 'title.text': { control: 'text' } } }, { args })).not.toThrow()
    expect(thrown(() => check({ controls: { color: { control: 'color' } } }, { args })).code).toBe(
      'DESCRIPTOR_INVALID'
    )
    expect(() => check({ controls: { anything: { control: 'color' } } })).not.toThrow()
  })

  it('checks the preview tree with parseBlueprint and keeps its error on cause', () => {
    expect(() => check({ preview: { tag: 'card@1', children: [{ tag: 'x@1' }] } })).not.toThrow()
    const error = thrown(() => check({ preview: { tag: 1 } }))
    expect(error.code).toBe('DESCRIPTOR_INVALID')
    expect((error.cause as { code?: string }).code).toBe('BLUEPRINT_INVALID')
  })
})
