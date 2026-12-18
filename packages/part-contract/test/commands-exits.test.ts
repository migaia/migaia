import { describe, expect, it } from 'vitest'
import { CommandLevel, commandRoute, Commands } from '../src/commands/index.ts'

describe('idempotency and exits', () => {
  it('lists the twelve commands without idempotency keys and the routes per level', () => {
    expect(
      Object.values(Commands)
        .filter((d) => d.idempotency === 'none')
        .map((d) => d.name)
        .sort()
    ).toEqual(
      [
        'auth.signup',
        'auth.login',
        'editor.redeem',
        'editor.launch',
        'org.issueToken',
        'auth.createPersonalToken',
        'org.bootstrap',
        'auth.requestPasswordReset',
        'auth.resetPassword',
        'auth.confirmEmailChange',
        'org.deleteTenant',
        'org.deleteWorkspace'
      ].sort()
    )
    expect(commandRoute(Commands['auth.login'])).toBe('POST /cmd/auth.login')
    expect(commandRoute(Commands['org.invite'])).toBe('POST /t/:tenant/cmd/org.invite')
    expect(commandRoute(Commands['draft.save'])).toBe('POST /t/:tenant/w/:workspace/cmd/draft.save')
    expect(commandRoute(Commands['org.bootstrap'])).toBeUndefined()
    expect(
      Object.values(Commands)
        .filter((d) => d.devOnly === true)
        .map((d) => d.name)
    ).toEqual(['dev.outbox'])
    expect(
      Object.values(Commands)
        .filter((d) => d.cliOnly === true)
        .map((d) => d.name)
    ).toEqual(['org.bootstrap'])
    expect(Object.values(CommandLevel)).not.toContain('account')
  })
})
