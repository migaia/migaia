import { describe, expect, it } from 'vitest'
import { FieldRead, validateDescriptor } from '../src/index.ts'

/** Validates a field part with the given read mode. */
const field = (read: string) => () =>
  validateDescriptor({
    kind: 'part',
    id: 'input@1',
    events: { valueChange: { kind: 'component' } },
    behavior: { field: { value: 'value', change: 'valueChange', read } }
  })

describe('field read modes', () => {
  it('adds detail-value and detail-checked', () => {
    expect(FieldRead).toEqual({
      detail: 'detail',
      targetValue: 'target-value',
      targetChecked: 'target-checked',
      detailValue: 'detail-value',
      detailChecked: 'detail-checked'
    })
    for (const read of [
      'detail',
      'target-value',
      'target-checked',
      'detail-value',
      'detail-checked'
    ])
      expect(field(read)).not.toThrow()
    expect(field('detail-text')).toThrow()
  })
})
