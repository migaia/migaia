import { describe, expect, it } from 'vitest'
import { checkJsonValue } from '../src/index.ts'
import {
  normalizeVersionNote,
  VERSION_NOTE_JSON_SCHEMA,
  VERSION_NOTE_POLICY,
  validateVersionNote
} from '../src/commands/index.ts'

/** A complete valid note. */
const full = {
  title: '上线',
  description: 'd',
  changeType: 'feature' as const,
  tags: ['a', 'b'],
  links: [{ title: 'PR', url: 'https://x.test/1' }]
}
/** `path code` pairs of a value's issues. */
const codes = (value: unknown, options?: { titleRequired?: boolean }) =>
  validateVersionNote(value, options).map((issue) => `${issue.path} ${issue.code}`)
/** Tag list of `count` distinct tags. */
const tags = (count: number) => Array.from({ length: count }, (_, i) => `t${i}`)

/** Samples used by the consistency check. */
const samples: unknown[] = [
  full,
  {},
  { title: '   ' },
  { title: 'x'.repeat(121) },
  { description: 'x'.repeat(8001) },
  { changeType: 'chore' },
  { tags: tags(17) },
  { tags: [...tags(16), 't0'] },
  { tags: ['x'.repeat(41)] },
  { tags: [''] },
  { links: Array.from({ length: 9 }, () => ({ title: 't', url: 'https://x' })) },
  { links: [{ title: 'x'.repeat(121), url: 'https://x' }] },
  { links: [{ title: 't', url: 'http://x' }] },
  { links: [{ title: 't', url: 'https://' }] },
  { author: 'a' },
  { authorKind: 'human' },
  { createdAt: 'x' },
  { provenance: {} },
  { foo: 1 },
  null,
  [],
  'x',
  { tags: tags(65) },
  { title: 1 },
  { links: [{ title: 't' }] },
  { links: ['x'] },
  { title: 'a' },
  { description: '' },
  { changeType: 'fix' },
  { tags: [] },
  { links: [] },
  { title: 'a', tags: ['x', 'x'] },
  { changeType: 'revert', title: 'r' },
  { links: [{ title: 'a', url: 'https://a.b/c?d' }] },
  { tags: tags(16) },
  { title: 'x'.repeat(120) }
]

describe('version note checks', () => {
  it('reports each documented problem', () => {
    expect(validateVersionNote(full)).toEqual([])
    const missing = validateVersionNote({}, { titleRequired: true })
    expect(missing).toHaveLength(1)
    expect(missing[0]).toMatchObject({ path: 'title', code: 'required' })
    expect(missing[0]!.message.length).toBeGreaterThan(0)
    expect(codes({ title: '   ' }, { titleRequired: true })).toEqual(['title required'])
    expect(codes({ title: 'x'.repeat(121) })).toEqual(['title tooLong'])
    expect(codes({ description: 'x'.repeat(8001) })).toEqual(['description tooLong'])
    expect(codes({ changeType: 'chore' })).toEqual(['changeType enum'])
    expect(codes({ tags: tags(17) })).toEqual(['tags tooMany'])
    expect(codes({ tags: [...tags(16), 't0'] })).toEqual([])
    expect(codes({ tags: ['x'.repeat(41)] })).toEqual(['tags.0 tooLong'])
    expect(codes({ tags: [''] })).toEqual(['tags.0 tooShort'])
    expect(
      codes({ links: Array.from({ length: 9 }, () => ({ title: 't', url: 'https://x' })) })
    ).toEqual(['links tooMany'])
    expect(codes({ links: [{ title: 'x'.repeat(121), url: 'https://x' }] })).toEqual([
      'links.0.title tooLong'
    ])
    expect(codes({ links: [{ title: 't', url: 'http://x' }] })).toEqual(['links.0.url protocol'])
    expect(codes({ links: [{ title: 't', url: 'https://' }] })).toEqual(['links.0.url url'])
    for (const field of ['author', 'authorKind', 'createdAt', 'provenance', 'foo'])
      expect(codes({ [field]: 'x' })).toEqual([`${field} notAllowed`])
    expect(codes({ title: 'x'.repeat(121), changeType: 'chore', foo: 1 })).toHaveLength(3)
    for (const value of [null, [], 'x']) expect(codes(value)).toEqual([' type'])
  })
})

describe('version note schema consistency', () => {
  it('never lets the schema reject what the check accepts', () => {
    for (const value of samples) {
      const schemaOk = checkJsonValue(VERSION_NOTE_JSON_SCHEMA, value) === undefined
      const issues = validateVersionNote(value)
      if (!schemaOk) expect([value, issues.length > 0]).toEqual([value, true])
      if (issues.length === 0) expect([value, schemaOk]).toEqual([value, true])
    }
  })

  it('states the note policy', () => {
    const required = Object.entries(VERSION_NOTE_POLICY)
      .filter(([, policy]) => policy === 'required')
      .map(([name]) => name)
      .sort()
    expect(required).toEqual([
      'asset.replace',
      'draft.checkpoint',
      'draft.restore',
      'material.activate',
      'material.deprecate',
      'material.restore',
      'material.revise',
      'release.promote',
      'release.publish',
      'release.rollback'
    ])
    expect(VERSION_NOTE_POLICY['draft.save']).toBe('requiredWithLabel')
  })
})

describe('normalizeVersionNote', () => {
  it('trims the title and deduplicates tags without touching the input', () => {
    const input = Object.freeze({
      title: '  上线  ',
      tags: Object.freeze(['a', '首页', 'a']),
      description: 'd'
    })
    expect(normalizeVersionNote(input)).toEqual({
      title: '上线',
      tags: ['a', '首页'],
      description: 'd'
    })
    expect(normalizeVersionNote(full)).toEqual(full)
    expect(input.title).toBe('  上线  ')
  })
})
