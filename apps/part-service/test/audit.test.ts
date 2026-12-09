import { afterEach, describe, expect, it } from 'vitest'
import { codeOf, key, Org } from './org.ts'

/** Fixtures to close. */
const open: Org[] = []

afterEach(async () => {
  for (const org of open.splice(0)) await org.close()
})

describe('audit listing', () => {
  it('lists newest first, across pages and within one millisecond', async () => {
    const org = await Org.open()
    open.push(org)
    for (const label of ['a', 'b', 'c']) {
      org.h.advance(1000)
      await org.ok('draft.checkpoint', {
        project: 'site',
        expectedVersion: 0,
        label,
        note: { title: label }
      })
    }
    // A refused checkpoint in the same millisecond as the last one is still listed first.
    await org.cmd('draft.checkpoint', {
      project: 'site',
      expectedVersion: 99,
      label: 'stale',
      note: { title: 'stale' }
    })
    /** Every record of the project. */
    const all = await org.read('audit.list', { project: 'site' })
    expect(all.items[0]).toMatchObject({ outcome: 'rejected', at: all.items[1].at })
    /** Times of the records as listed. */
    const times = all.items.map((item: { at: string }) => item.at)
    expect(times).toEqual([...times].sort().reverse())
    expect(times[0] > times.at(-1)).toBe(true)
    /** First page of two. */
    const first = await org.read('audit.list', { project: 'site', limit: 2 })
    /** The rest. */
    const rest = await org.read('audit.list', { project: 'site', limit: 200, cursor: first.next })
    expect([...first.items, ...rest.items]).toEqual(all.items)
  })

  it('lists writes and refusals and filters by project, principal and source', async () => {
    const org = await Org.open()
    open.push(org)
    await org.project('other')
    const agent = await org.agent([{ scope: { workspace: 'shop' }, access: 'write' }])
    await org.ok(
      'draft.checkpoint',
      { project: 'site', expectedVersion: 0, label: 'x', note: { title: 't' } },
      { bearer: agent.token }
    )
    expect(
      codeOf(
        await org.cmd(
          'release.publish',
          { idempotencyKey: key(), project: 'site', env: 'dev', note: { title: 't' } },
          { bearer: agent.token }
        )
      )
    ).toBe('COMMAND_AGENT_FORBIDDEN')
    const issued = await org.h.call(
      'org.issueToken',
      { principal: agent.id, label: 'again', expiresInDays: 1 },
      { session: org.owner.session, tenant: org.tenant }
    )
    const all = await org.read('audit.list', {})
    expect(all.items.length).toBeGreaterThan(3)
    expect(JSON.stringify(all)).not.toContain(issued.body.output.token)
    const site = await org.read('audit.list', { project: 'site' })
    expect(site.items.every((item: { project?: string }) => item.project === 'site')).toBe(true)
    // Newest first: the refused publish came last.
    expect(site.items.map((item: { outcome: string }) => item.outcome)).toEqual([
      'rejected',
      'ok',
      'ok'
    ])
    const bots = await org.read('audit.list', { source: 'agent' })
    expect(bots.items.length).toBe(2)
    expect(bots.items.every((item: { authorKind: string }) => item.authorKind === 'agent')).toBe(
      true
    )
    const mine = await org.read('audit.list', { principal: agent.id })
    expect(mine.items.length).toBe(2)
    const paged = await org.read('audit.list', { limit: 2 })
    expect(paged.items).toHaveLength(2)
    const rest = await org.read('audit.list', { limit: 200, cursor: paged.next })
    expect(paged.items.length + rest.items.length).toBe(all.items.length)
  })

  it('records account failure audits and resolved user principals on public account commands', async () => {
    /** Fixture for public account command audits. */
    const org = await Org.open()
    open.push(org)

    // Signup tenant audit should attribute the new user id and displayName.
    const signupAudits = (
      await org.h.store.kv.scan<{ command?: string; principal: string; actor: string }>(
        `t/${org.tenant}/audit/`
      )
    )
      .map((entry) => entry.value)
      .filter((entry) => entry.command === 'auth.signup')
    expect(signupAudits).toHaveLength(1)
    expect(signupAudits[0]?.principal).toBe(org.owner.id)
    expect(signupAudits[0]?.actor).toBe('O')

    // Expired password reset must leave an account failure audit with the resolved user id.
    await org.h.call('auth.requestPasswordReset', { email: 'o@x.io' })
    const resetLink = (await org.h.outbox()).at(-1)?.link as string
    const resetToken = resetLink.split('/reset/')[1] as string
    org.h.advance(31 * 60000)
    const expiredReset = await org.h.call('auth.resetPassword', {
      token: resetToken,
      password: 'new password here'
    })
    expect(codeOf(expiredReset)).toBe('RESET_LINK_INVALID')
    const accountAuditsAfterFail = (
      await org.h.store.kv.scan<{
        command?: string
        outcome: string
        code?: string
        principal: string
        actor: string
      }>(`id/account-audit/${org.owner.id}/`)
    ).map((entry) => entry.value)
    expect(accountAuditsAfterFail).toContainEqual(
      expect.objectContaining({
        command: 'auth.resetPassword',
        outcome: 'rejected',
        code: 'RESET_LINK_INVALID',
        principal: org.owner.id,
        actor: 'O'
      })
    )

    // Successful password reset must record the resolved user id and actor.
    await org.h.call('auth.requestPasswordReset', { email: 'o@x.io' })
    const validResetLink = (await org.h.outbox()).at(-1)?.link as string
    const validResetToken = validResetLink.split('/reset/')[1] as string
    const okReset = await org.h.call('auth.resetPassword', {
      token: validResetToken,
      password: 'brand new password'
    })
    expect(okReset.status).toBe(200)
    const accountAuditsAfterOk = (
      await org.h.store.kv.scan<{
        command?: string
        outcome: string
        principal: string
        actor: string
      }>(`id/account-audit/${org.owner.id}/`)
    ).map((entry) => entry.value)
    expect(accountAuditsAfterOk).toContainEqual(
      expect.objectContaining({
        command: 'auth.resetPassword',
        outcome: 'ok',
        principal: org.owner.id,
        actor: 'O'
      })
    )
  })
})
