import { describe, expect, it } from 'vitest'
import { effectiveTags, validateAnnotation } from '../src/commands/index.ts'

describe('version annotations', () => {
  it('validates annotations', () => {
    expect(validateAnnotation({ text: '已评审' })).toEqual([])
    expect(validateAnnotation({ tags: ['已评审'] })).toEqual([])
    expect(validateAnnotation({ tags: ['a', 'a'] })).toEqual([])
    expect(validateAnnotation({}).map((i) => i.code)).toEqual(['required'])
    expect(validateAnnotation({ text: '  ', tags: [] }).map((i) => i.code)).toEqual(['required'])
    expect(
      validateAnnotation({ text: 'x'.repeat(8001) }).map((i) => `${i.path} ${i.code}`)
    ).toEqual(['text tooLong'])
    expect(
      validateAnnotation({ text: 'x', author: 'a' }).map((i) => `${i.path} ${i.code}`)
    ).toEqual(['author notAllowed'])
  })

  it('merges effective tags in first-occurrence order, linearly', () => {
    expect(
      effectiveTags({ tags: ['首页', 'a'] }, [{ tags: ['a', '已评审'] }, { text: 'x' }])
    ).toEqual(['首页', 'a', '已评审'])
    const annotations = Array.from({ length: 10000 }, (_, i) => ({
      tags: Array.from({ length: 16 }, (_, j) => `t${(i + j) % 50}`)
    }))
    const start = performance.now()
    expect(effectiveTags({}, annotations)).toHaveLength(50)
    expect(performance.now() - start).toBeLessThan(200)
  })
})
