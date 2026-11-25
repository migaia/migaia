import { describe, expect, it } from 'vitest'
import { checkJsonValue, toCatalogSchema } from '../src/index.ts'
import { Commands, type ICommandName } from '../src/commands/index.ts'
import { H, K } from './fixtures/command-examples.ts'

/** True when the command's input schema accepts the value. */
const ok = (name: ICommandName, value: unknown) =>
  (Commands[name].input['~standard'].validate(value) as { issues?: unknown }).issues === undefined
/** The nine profile commands. */
const PROFILE = [
  'auth.updateProfile',
  'auth.requestEmailChange',
  'auth.confirmEmailChange',
  'auth.changePassword',
  'auth.listSessions',
  'auth.revokeSession',
  'auth.revokeOtherSessions',
  'auth.setDefaultTenant',
  'org.leaveTenant'
] as const

describe('profile commands', () => {
  it('declares the nine profile commands', () => {
    for (const name of PROFILE) {
      expect(Commands[name].agent).toBe(false)
      expect(Commands[name].level).toBe(name === 'org.leaveTenant' ? 'tenant' : 'service')
      if (name !== 'auth.confirmEmailChange')
        expect(Commands[name].requires).toMatchObject({ app: 'console' })
    }
    expect(Commands['org.leaveTenant'].requires).toEqual({
      kind: 'tenant',
      role: 'member',
      app: 'console'
    })
    expect(Commands['auth.confirmEmailChange'].requires).toEqual({ kind: 'public' })
    expect(ok('auth.confirmEmailChange', { token: 'a'.repeat(42) })).toBe(false)
    expect(
      ok('auth.changePassword', {
        idempotencyKey: K,
        currentPassword: 'password-1',
        newPassword: 'x'.repeat(9)
      })
    ).toBe(false)
    expect(ok('auth.changePassword', { idempotencyKey: K, newPassword: 'password-1' })).toBe(false)
    expect(ok('auth.requestEmailChange', { idempotencyKey: K, newEmail: 'a@b.c' })).toBe(false)
    expect(
      ok('auth.requestEmailChange', {
        idempotencyKey: K,
        newEmail: 'ab.c',
        currentPassword: 'password-1'
      })
    ).toBe(false)
    const sessions = toCatalogSchema(Commands['auth.listSessions'].output)
    const session = {
      publicId: '0123456789abcdef',
      app: 'console',
      device: '',
      lastUsedSecondsAgo: 1,
      current: true
    }
    expect(checkJsonValue(sessions, { items: [session] })).toBeUndefined()
    expect(checkJsonValue(sessions, { items: [{ ...session, token: 'x' }] })).toBeDefined()
    expect(ok('auth.revokeSession', { idempotencyKey: K, publicId: '0123456789abcde' })).toBe(false)
    const profile = { idempotencyKey: K, expectedVersion: 1 }
    expect(ok('auth.updateProfile', { idempotencyKey: K, avatar: null })).toBe(false)
    expect(ok('auth.updateProfile', { ...profile, avatar: null })).toBe(true)
    expect(ok('auth.updateProfile', { ...profile, avatar: `asset:${H}` })).toBe(true)
    expect(ok('auth.updateProfile', { ...profile, avatar: 'x' })).toBe(false)
    expect(ok('auth.updateProfile', { ...profile, displayName: 'x'.repeat(81) })).toBe(false)
  })
})
