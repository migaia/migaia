import { describe, expect, it } from 'vitest'
import { parseMessage } from '../src/index.ts'

describe('message pattern parser', () => {
  it('parses valid string, plural and select messages and collects unique args', () => {
    /** Plain interpolation. */
    const hello = parseMessage('你好，{name}')
    expect(hello.ok).toBe(true)
    if (hello.ok) expect(hello.message.args).toEqual(['name'])

    /** Number percent format. */
    const pct = parseMessage('{n, number, percent}')
    expect(pct.ok).toBe(true)
    if (pct.ok) expect(pct.message.args).toEqual(['n'])

    /** Date long format. */
    const day = parseMessage('{d, date, long}')
    expect(day.ok).toBe(true)
    if (day.ok) expect(day.message.args).toEqual(['d'])

    /** Escaped braces produce no args. */
    const escaped = parseMessage('{{x}}')
    expect(escaped.ok).toBe(true)
    if (escaped.ok) {
      expect(escaped.message.args).toEqual([])
      expect(escaped.message.kind).toBe('pattern')
      if (escaped.message.kind === 'pattern')
        expect(escaped.message.parts).toEqual([{ kind: 'text', text: '{x}' }])
    }

    /** Plural message with exact match and count placeholder. */
    const plural = parseMessage({
      $plural: 'n',
      '=0': '没有',
      one: '# item',
      other: '# items'
    })
    expect(plural.ok).toBe(true)
    if (plural.ok) expect(plural.message.args).toEqual(['n'])

    /** Select message. */
    const select = parseMessage({ $select: 'kind', a: 'A', other: 'O' })
    expect(select.ok).toBe(true)
    if (select.ok) expect(select.message.args).toEqual(['kind'])
  })

  it('rejects malformed patterns and plural objects with error offsets', () => {
    /** Unclosed placeholder brace. */
    const unclosed = parseMessage('{name')
    expect(unclosed.ok).toBe(false)
    if (!unclosed.ok) expect(unclosed.offset).toBe(0)

    /** Unsupported number style. */
    const badStyle = parseMessage('{n, number, money}')
    expect(badStyle.ok).toBe(false)
    if (!badStyle.ok) expect(badStyle.offset).toBeGreaterThanOrEqual(0)

    /** Plural object missing required `other` branch. */
    const noOther = parseMessage({ $plural: 'n', one: 'x' })
    expect(noOther.ok).toBe(false)

    /** Plural object with unknown category key. */
    const badCase = parseMessage({ $plural: 'n', other: 'x', lots: 'y' })
    expect(badCase.ok).toBe(false)
  })

  it('stores a __proto__ $select case as an own property without mutating prototype', () => {
    /** Select message carrying an own **proto** branch key parsed from JSON. */
    const raw = JSON.parse('{"$select":"kind","__proto__":"proto text","other":"fallback"}')
    /** Parsed select message. */
    const parsed = parseMessage(raw)
    expect(parsed.ok).toBe(true)
    if (parsed.ok && parsed.message.kind === 'select') {
      expect(Object.hasOwn(parsed.message.cases, '__proto__')).toBe(true)
      expect(parsed.message.cases['__proto__']).toEqual([{ kind: 'text', text: 'proto text' }])
      expect(Object.getPrototypeOf(parsed.message.cases)).toBeNull()
    }
  })

  it('rejects $plural and $select messages whose other branch is inherited', () => {
    /** Plural object inheriting a string `other` property from its prototype. */
    const inheritedPlural = Object.assign(Object.create({ other: '# items' }), {
      $plural: 'n',
      one: '# item'
    })
    expect(parseMessage(inheritedPlural).ok).toBe(false)

    /** Select object inheriting a string `other` property from its prototype. */
    const inheritedSelect = Object.assign(Object.create({ other: 'fallback' }), {
      $select: 'kind',
      a: 'A'
    })
    expect(parseMessage(inheritedSelect).ok).toBe(false)
  })
})
