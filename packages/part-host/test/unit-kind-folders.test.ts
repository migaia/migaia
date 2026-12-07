/**
 * Every unit kind a `defineXXX` call declares has one project folder, and the package exports that
 * table, so the editor server creating a unit uses the same folders the scanner reads.
 */
import { describe, expect, it } from 'vitest'
import { DEFINE_CALL_TO_KIND } from '../src/define-extract.ts'
import { UNIT_KIND_TO_FOLDER } from '../src/index.ts'

describe('unit kind folders', () => {
  it('cover every declared unit kind', () => {
    // Bounded: DEFINE_CALL_TO_KIND is a fixed table of the define helpers.
    for (const kind of Object.values(DEFINE_CALL_TO_KIND)) {
      expect(UNIT_KIND_TO_FOLDER[kind], kind).toBeTypeOf('string')
    }
    expect(UNIT_KIND_TO_FOLDER.theme).toBe('themes')
    expect(UNIT_KIND_TO_FOLDER.flow).toBe('flows')
  })
})
