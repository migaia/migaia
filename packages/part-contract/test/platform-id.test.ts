import { describe, expect, it } from 'vitest'
import { isPlatformId, isScopedMaterialId, PLATFORM_ID_PATTERN } from '../src/index.ts'
import { Commands } from '../src/commands/index.ts'

/** Valid and invalid ids. */
const valid = ['shop', 'a', 'p1-x', `a${'b'.repeat(62)}`]
const invalid = ['-', '1abc', 'Abc', 'a_b', '', `a${'b'.repeat(63)}`]

describe('platform ids', () => {
  it('accepts the same set as the pattern', () => {
    const pattern = new RegExp(PLATFORM_ID_PATTERN, 'u')
    for (const id of valid) expect([isPlatformId(id), pattern.test(id)]).toEqual([true, true])
    for (const id of invalid) expect([isPlatformId(id), pattern.test(id)]).toEqual([false, false])
  })

  it('applies the grammar to command id fields', () => {
    const key = { idempotencyKey: 'key-12345' }
    const validate = (name: keyof typeof Commands, value: unknown) =>
      (Commands[name].input['~standard'].validate(value) as { issues?: unknown }).issues ===
      undefined
    for (const bad of ['-', '1abc']) {
      expect(validate('org.createWorkspace', { ...key, id: bad, title: 'T' })).toBe(false)
      expect(validate('org.createProject', { ...key, id: bad, title: 'T' })).toBe(false)
      expect(
        validate('org.grant', { ...key, principal: 'u', scope: { workspace: bad }, access: 'read' })
      ).toBe(false)
      expect(
        validate('org.grant', {
          ...key,
          principal: 'u',
          scope: { workspace: 'shop', project: bad },
          access: 'read'
        })
      ).toBe(false)
    }
    expect(validate('org.createWorkspace', { ...key, id: 'shop', title: 'T' })).toBe(true)
    expect(isScopedMaterialId('t-1acme.hero@1')).toBe(false)
  })
})
