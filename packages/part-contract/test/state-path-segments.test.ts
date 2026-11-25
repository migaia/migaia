import { describe, expect, it } from 'vitest'
import { formatAddress, isValueRef, parseAddress, valueRefPath } from '../src/index.ts'

describe('$state segment paths', () => {
  it('accepts non-empty lists of strings and references and reports the known prefix', () => {
    /** Row-dependent state reference. */
    const ref = { $state: ['dialog', 'values', { $item: 'name' }] }
    expect(isValueRef(ref)).toBe(true)
    expect(valueRefPath(ref as never)).toBe('dialog.values.*')
    expect(isValueRef({ $state: [] })).toBe(false)
    expect(isValueRef({ $state: ['dialog', ''] })).toBe(false)
    expect(isValueRef({ $state: ['dialog', 3] })).toBe(false)
    expect(isValueRef({ $item: ['name'] })).toBe(false)
  })
})

describe('nested row addresses', () => {
  it('formats and parses the row key chain of nested templates; single keys stay as they were', () => {
    expect(formatAddress({ segments: ['a', 'b'], itemKey: 'x/y' })).toBe('a/b@item:x%2Fy')
    expect(parseAddress('a/b@item:x%2Fy')).toEqual({ segments: ['a', 'b'], itemKey: 'x/y' })
    /** Nested address. */
    const nested = formatAddress({ segments: ['a', 'b'], itemKey: '1', itemPath: ['A/B', '1'] })
    expect(nested).toBe('a/b@item:A%2FB/1')
    expect(parseAddress(nested)).toEqual({
      segments: ['a', 'b'],
      itemKey: '1',
      itemPath: ['A/B', '1']
    })
    expect(() => parseAddress('a@item:x/')).toThrow(
      expect.objectContaining({ code: 'ADDRESS_INVALID' })
    )
  })
})
