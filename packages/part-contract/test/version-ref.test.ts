import { describe, expect, it } from 'vitest'
import {
  formatVersionRef,
  LABEL_PATTERN,
  parseVersionRef,
  PROJECT_VERSION_REF_PATTERN,
  REVISION_REF_PATTERN,
  VERSION_REF_PATTERN
} from '../src/commands/index.ts'

/** A valid content hash. */
const H = `sha256-${'A'.repeat(43)}`
/** One valid sample per form with its parsed value. */
const VALID: readonly [string, unknown][] = [
  [`checkpoint:${H}`, { type: 'checkpoint', id: H }],
  [`snapshot:${H}`, { type: 'snapshot', hash: H }],
  ['env:prod', { type: 'env', env: 'prod' }],
  ['release:prod@3', { type: 'release', env: 'prod', sequence: 3 }],
  ['release:prod@999999999999999', { type: 'release', env: 'prod', sequence: 999999999999999 }],
  ['label:上线前', { type: 'label', label: '上线前' }],
  [`revision:t-acme.hero@1#${H}`, { type: 'revision', materialId: 't-acme.hero@1', hash: H }]
]
/** Invalid samples. */
const INVALID = [
  'checkpoint:abc',
  'env:qa',
  'release:prod@0',
  'release:prod@01',
  'release:prod@1.5',
  'label:',
  'label: x',
  'label:a b',
  'label:a:b',
  'label:a\u0007',
  `revision:bad#${H}`,
  'unknown:x',
  '',
  'release:prod@1234567890123456'
]

describe('version references', () => {
  it('parses and formats every form', () => {
    for (const [text, ref] of VALID) {
      expect(parseVersionRef(text)).toEqual(ref)
      expect(formatVersionRef(parseVersionRef(text)!)).toBe(text)
    }
    for (const text of INVALID) expect(parseVersionRef(text)).toBeUndefined()
  })

  it('keeps the patterns consistent with the parser', () => {
    const pattern = new RegExp(VERSION_REF_PATTERN, 'u')
    for (const text of [...VALID.map(([t]) => t), ...INVALID])
      expect(pattern.test(text)).toBe(parseVersionRef(text) !== undefined)
    const label = new RegExp(LABEL_PATTERN, 'u')
    for (const text of [...VALID.map(([t]) => t), ...INVALID].filter((t) => t.startsWith('label:')))
      expect(label.test(text.slice('label:'.length))).toBe(parseVersionRef(text) !== undefined)
    const revision = new RegExp(REVISION_REF_PATTERN, 'u')
    const project = new RegExp(PROJECT_VERSION_REF_PATTERN, 'u')
    for (const text of [...VALID.map(([t]) => t), ...INVALID]) {
      expect(revision.test(text) && project.test(text)).toBe(false)
      expect(revision.test(text) || project.test(text)).toBe(pattern.test(text))
    }
  })

  it('returns quickly on long input', () => {
    const long = `label:${'x'.repeat(100000)}`
    const start = performance.now()
    expect(parseVersionRef(long)).toBeUndefined()
    expect(new RegExp(VERSION_REF_PATTERN, 'u').test(long)).toBe(false)
    expect(performance.now() - start).toBeLessThan(50)
  })
})
