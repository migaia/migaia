/**
 * The `TS-` header list: every name carries the series prefix, the browser lists name only known
 * headers and no wildcard, and header text survives the encoding for any character.
 */
import { describe, expect, it } from 'vitest'
import {
  decodeHeaderText,
  encodeHeaderText,
  TS_BROWSER_REQUEST_HEADERS,
  TS_BROWSER_RESPONSE_HEADERS,
  TS_REQUEST_ID_PATTERN,
  TsHeader,
  readTsFailure
} from '../src/index.ts'

describe('TS- header list', () => {
  it('names every header in lower case with the ts- prefix, each once', () => {
    /** All header names. */
    const all = Object.values(TsHeader)
    for (const name of all) expect(name).toMatch(/^ts-[a-z]+(-[a-z]+)*$/)
    expect(new Set(all).size).toBe(all.length)
  })

  it('lets a browser send the credential and read the failure headers, never the session', () => {
    expect(TS_BROWSER_REQUEST_HEADERS).toContain(TsHeader.authorization)
    expect(TS_BROWSER_RESPONSE_HEADERS).toEqual(
      expect.arrayContaining([TsHeader.errorCode, TsHeader.errorMessage, TsHeader.requestId])
    )
    for (const list of [TS_BROWSER_REQUEST_HEADERS, TS_BROWSER_RESPONSE_HEADERS]) {
      expect(list).not.toContain('*')
      expect(list).not.toContain(TsHeader.sessionSet)
      expect(list).not.toContain(TsHeader.sessionClear)
    }
  })

  it('keeps plain text readable and restores any text after decoding', () => {
    expect(encodeHeaderText('the scope does not exist')).toBe('the scope does not exist')
    /** Text with a non-ASCII word, a percent sign and a line break. */
    const text = 'Product "灯 50%" not found\nnext'
    /** Encoded header value. */
    const value = encodeHeaderText(text)
    expect(value).toMatch(/^[\x20-\x7e]+$/)
    expect(decodeHeaderText(value)).toBe(text)
  })

  it('returns a value it cannot decode unchanged instead of throwing', () => {
    expect(decodeHeaderText('100% done')).toBe('100% done')
    expect(decodeHeaderText('bad %E0%A4 tail')).toBe('bad %E0%A4 tail')
  })

  it('reads the failure code and the decoded fallback message of a response', () => {
    expect(
      readTsFailure(
        new Headers({
          [TsHeader.errorCode]: 'BUILD_BUSY',
          [TsHeader.errorMessage]: '%E7%81%AF%2050%25'
        })
      )
    ).toEqual({ code: 'BUILD_BUSY', message: '灯 50%' })
    expect(readTsFailure(new Headers({ [TsHeader.errorCode]: 'BUILD_BUSY' }))).toEqual({
      code: 'BUILD_BUSY',
      message: ''
    })
    expect(readTsFailure(new Headers({ [TsHeader.errorMessage]: 'text' }))).toBeUndefined()
    expect(readTsFailure(new Headers({ [TsHeader.errorCode]: '' }))).toBeUndefined()
  })

  it('accepts request ids of 8 to 64 safe characters only', () => {
    expect(TS_REQUEST_ID_PATTERN.test('trace-01.a_b')).toBe(true)
    expect(TS_REQUEST_ID_PATTERN.test(crypto.randomUUID())).toBe(true)
    expect(TS_REQUEST_ID_PATTERN.test('short')).toBe(false)
    expect(TS_REQUEST_ID_PATTERN.test('bad id with spaces')).toBe(false)
    expect(TS_REQUEST_ID_PATTERN.test('a'.repeat(65))).toBe(false)
  })
})
