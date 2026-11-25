import { afterEach, describe, expect, it } from 'vitest'
import { StoreKey } from '../src/text.ts'
import { PASSWORD } from './identity/harness.ts'
import { codeOf, key, NOTE, Org } from './org.ts'

/** Fixtures to close. */
const open: Org[] = []

afterEach(async () => {
  for (const org of open.splice(0)) await org.close()
})

/** Every stored key and value, as text. */
async function everything(org: Org): Promise<string> {
  return JSON.stringify(await org.h.store.kv.scan(''))
}

describe('idempotency keys', () => {
  it('replays a key, refuses a reused key, frees refused keys and expires after 24 hours', async () => {
    const org = await Org.open()
    open.push(org)
    const reused = key()
    const input = {
      idempotencyKey: reused,
      project: 'site',
      expectedVersion: 0,
      label: 'one',
      note: NOTE
    }
    const first = await org.cmd('draft.checkpoint', input)
    const second = await org.cmd('draft.checkpoint', input)
    expect(second.text).toBe(first.text)
    expect((await org.read('draft.history', { project: 'site' })).items).toHaveLength(1)
    expect(codeOf(await org.cmd('draft.checkpoint', { ...input, note: { title: 'other' } }))).toBe(
      'IDEMPOTENCY_KEY_REUSED'
    )
    const headerOnly = await org.cmd(
      'draft.checkpoint',
      { project: 'site', expectedVersion: 0, label: 'h', note: NOTE },
      { session: org.owner.session, headers: { 'idempotency-key': key() } }
    )
    expect(codeOf(headerOnly)).toBe('IDEMPOTENCY_KEY_REQUIRED')
    const retry = key()
    expect(
      codeOf(
        await org.cmd('draft.save', {
          idempotencyKey: retry,
          project: 'site',
          expectedVersion: 9,
          artifacts: []
        })
      )
    ).toBe('VERSION_CONFLICT')
    expect(
      (
        await org.cmd('draft.save', {
          idempotencyKey: retry,
          project: 'site',
          expectedVersion: 0,
          artifacts: []
        })
      ).status
    ).toBe(200)
    const other = await org.member('m@x.io', [{ scope: { workspace: 'shop' }, access: 'write' }])
    const byOther = await org.cmd(
      'draft.save',
      { idempotencyKey: retry, project: 'site', expectedVersion: 1, artifacts: [] },
      other.session
    )
    expect(byOther.status, byOther.text).toBe(200)
    org.h.advance(24 * 3600 * 1000 + 1000)
    const login = await org.h.call('auth.login', { email: 'o@x.io', password: PASSWORD })
    const session = login.headers.get('part-session-set') as string
    const again = await org.cmd(
      'draft.save',
      { idempotencyKey: retry, project: 'site', expectedVersion: 2, artifacts: [] },
      session
    )
    expect(again.status).toBe(200)
    expect(again.body.output.draftVersion).toBe(3)
  })

  it('keeps no records for secret-bearing and public commands; service records live under id/', async () => {
    const org = await Org.open()
    open.push(org)
    const agent = await org.agent([])
    const tokens = []
    for (let index = 0; index < 2; index += 1) {
      const issued = await org.h.call(
        'org.issueToken',
        { principal: agent.id, label: `t${index}`, expiresInDays: 1 },
        { session: org.owner.session, tenant: org.tenant }
      )
      tokens.push(issued.body.output.token as string)
    }
    expect(tokens[0]).not.toBe(tokens[1])
    const idem = JSON.stringify(
      (await org.h.store.kv.scan('')).filter((entry) => entry.key.includes('/idem'))
    )
    for (const token of tokens) expect(idem).not.toContain(token)
    const before = (await org.h.store.kv.scan('')).filter((entry) =>
      entry.key.includes('idem')
    ).length
    await org.h.call('auth.signup', { email: 'n@x.io', displayName: 'N', password: PASSWORD })
    await org.h.call('auth.login', { email: 'n@x.io', password: PASSWORD })
    await org.h.call('auth.requestPasswordReset', { email: 'n@x.io' })
    await org.h.call('auth.resetPassword', { token: 'x'.repeat(43), password: PASSWORD })
    expect(
      (await org.h.store.kv.scan('')).filter((entry) => entry.key.includes('idem')).length
    ).toBe(before)
    const profileKey = key()
    const me = (await org.h.call('auth.me', {}, { session: org.owner.session })).body.output.user
    const update = { idempotencyKey: profileKey, expectedVersion: me.version, displayName: 'Owner' }
    const one = await org.h.call('auth.updateProfile', update, { session: org.owner.session })
    const two = await org.h.call('auth.updateProfile', update, { session: org.owner.session })
    expect(two.text).toBe(one.text)
    expect((await org.h.store.kv.scan('id/idem/')).length).toBeGreaterThan(0)
    expect(
      await org.h.store.kv.scan(
        `t/${org.tenant}/idem/${encodeURIComponent(org.owner.id)}/${profileKey}`
      )
    ).toEqual([])
    expect(await everything(org)).not.toContain('correct horse battery')
  })

  it('replays org.archiveProject on idempotency retry instead of returning PROJECT_ARCHIVED', async () => {
    /** Fixture for archive retry replay. */
    const org = await Org.open()
    open.push(org)
    /** Shared idempotency key for both calls. */
    const idem = key()
    const first = await org.cmd('org.archiveProject', { idempotencyKey: idem, project: 'site' })
    expect(first.status).toBe(200)
    const retry = await org.cmd('org.archiveProject', { idempotencyKey: idem, project: 'site' })
    expect(retry.status).toBe(200)
    expect(retry.body.output.project.archived).toBe(true)
  })

  it('allows the same idempotencyKey across distinct workspaces without collision or cross-workspace replay', async () => {
    /** Fixture with shop and ops workspaces. */
    const org = await Org.open()
    open.push(org)
    await org.project('site', 'ops')
    /** Shared key reused intentionally in two different workspaces. */
    const sharedKey = key()
    const inShop = await org.cmd(
      'draft.save',
      { idempotencyKey: sharedKey, project: 'site', expectedVersion: 0, artifacts: [] },
      org.owner.session,
      'shop'
    )
    const inOps = await org.cmd(
      'draft.save',
      { idempotencyKey: sharedKey, project: 'site', expectedVersion: 0, artifacts: [] },
      org.owner.session,
      'ops'
    )
    expect(inShop.status).toBe(200)
    expect(inOps.status).toBe(200)
    // ops must actually have executed (draft version 1), not replayed shop's cached response.
    const opsDraft = await org.read('draft.get', { project: 'site' }, org.owner.session, 'ops')
    expect(opsDraft.draft.version).toBe(1)

    // Same key with different inputs in shop vs ops must not return IDEMPOTENCY_KEY_REUSED.
    const createKey = key()
    const createShop = await org.cmd(
      'org.createProject',
      { idempotencyKey: createKey, id: 'p-shop', title: 'Shop P' },
      org.owner.session,
      'shop'
    )
    const createOps = await org.cmd(
      'org.createProject',
      { idempotencyKey: createKey, id: 'p-ops', title: 'Ops P' },
      org.owner.session,
      'ops'
    )
    expect(createShop.status).toBe(200)
    expect(createOps.status).toBe(200)

    // Replaying in each workspace succeeds independently.
    const replayShop = await org.cmd(
      'draft.save',
      { idempotencyKey: sharedKey, project: 'site', expectedVersion: 0, artifacts: [] },
      org.owner.session,
      'shop'
    )
    expect(replayShop.text).toBe(inShop.text)
  })

  it('cleans up keys at exact expiry and preserves live records when an older expiry index entry is swept', async () => {
    /** Fixture with a controllable clock. */
    const org = await Org.open()
    open.push(org)
    /** Key whose record will expire at exact 24h boundary. */
    const exactKey = key()
    /** Record key of `exactKey`. */
    const exactRecordKey = StoreKey.tenant.idem(org.tenant, org.owner.id, exactKey, 'shop')
    expect(
      (
        await org.cmd('draft.save', {
          idempotencyKey: exactKey,
          project: 'site',
          expectedVersion: 0,
          artifacts: []
        })
      ).status
    ).toBe(200)

    // Advance by exactly 24 hours; the subsequent write must sweep `exactKey` at exact expiry.
    org.h.advance(24 * 3600 * 1000)
    /** Fresh session after the 24h jump. */
    const login = await org.h.call('auth.login', { email: 'o@x.io', password: PASSWORD })
    const session = login.headers.get('part-session-set') as string
    expect(
      (
        await org.cmd(
          'draft.save',
          { idempotencyKey: key(), project: 'site', expectedVersion: 1, artifacts: [] },
          session
        )
      ).status
    ).toBe(200)
    expect(await org.h.store.kv.json(exactRecordKey)).toBeUndefined()

    // Reuse `exactKey` to create a fresh live record, then plant a stale earlier expiry index entry.
    /** Reused write response whose live record must survive sweeping the stale index entry. */
    const reusedWrite = await org.cmd(
      'draft.save',
      { idempotencyKey: exactKey, project: 'site', expectedVersion: 2, artifacts: [] },
      session
    )
    expect(reusedWrite.status).toBe(200)
    /** Stale expiry index entry pointing to the same reused record key in the past. */
    const staleIndexKey = StoreKey.tenant.idemExp(
      org.tenant,
      org.owner.id,
      new Date(org.h.now - 1000).toISOString(),
      exactKey,
      'shop'
    )
    await org.h.store.kv.put(staleIndexKey, exactRecordKey)

    // Triggering a write sweeps the stale index entry but must keep the live record intact.
    expect(
      (
        await org.cmd(
          'draft.save',
          { idempotencyKey: key(), project: 'site', expectedVersion: 3, artifacts: [] },
          session
        )
      ).status
    ).toBe(200)
    expect(await org.h.store.kv.json(staleIndexKey)).toBeUndefined()
    /** Replay of the reused key must still return the cached live response rather than re-running. */
    const replay = await org.cmd(
      'draft.save',
      { idempotencyKey: exactKey, project: 'site', expectedVersion: 2, artifacts: [] },
      session
    )
    expect(replay.status).toBe(200)
    expect(replay.text).toBe(reusedWrite.text)
  })
})
