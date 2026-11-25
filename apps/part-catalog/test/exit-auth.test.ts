import { spawnSync } from 'node:child_process'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { CONSOLE } from './identity/harness.ts'
import { blueprintArtifact, codeOf, key, NOTE, Org } from './org.ts'

/** Fixtures to close. */
const open: Org[] = []

afterEach(async () => {
  for (const org of open.splice(0)) await org.close()
})

/** Server entry. */
const MAIN = join(import.meta.dirname, '..', 'src', 'main.ts')

describe('exit authorization and removed routes', () => {
  it('checks project access per command and per target environment', async () => {
    const org = await Org.open()
    open.push(org)
    await org.project('orders')
    await org.project('drafts-only')
    await org.manifest('drafts-only')
    const alice = await org.member('a@x.io', [
      { scope: { workspace: 'shop', project: 'orders' }, access: 'read' },
      { scope: { workspace: 'shop', project: 'drafts-only' }, access: 'write' }
    ])
    const save = await org.cmd(
      'draft.save',
      { idempotencyKey: key(), project: 'orders', expectedVersion: 0, artifacts: [] },
      alice.session
    )
    expect(codeOf(save)).toBe('AUTH_FORBIDDEN')
    await org.ok(
      'draft.save',
      {
        project: 'drafts-only',
        expectedVersion: 0,
        artifacts: [blueprintArtifact('home', null)]
      },
      alice.session
    )
    const prod = await org.cmd(
      'release.publish',
      { idempotencyKey: key(), project: 'drafts-only', env: 'prod', note: NOTE },
      alice.session
    )
    expect(codeOf(prod)).toBe('AUTH_FORBIDDEN')
    const dev = await org.cmd(
      'release.publish',
      { idempotencyKey: key(), project: 'drafts-only', env: 'dev', note: NOTE },
      alice.session
    )
    expect(dev.status).toBe(200)
  })

  it('answers the removed project routes with 404 REQUEST_INVALID', async () => {
    const org = await Org.open()
    open.push(org)
    for (const [method, path] of [
      ['GET', '/p/orders/drafts'],
      ['POST', '/p/orders/drafts/changesets'],
      ['GET', '/p/orders/env/dev/snapshot'],
      ['GET', `/t/${org.tenant}/w/shop/p/site/catalog`],
      ['PUT', `/t/${org.tenant}/assets/sha256-${'A'.repeat(43)}`]
    ] as const) {
      const answer = await org.h.request(method, path, method === 'GET' ? undefined : '{}', {
        session: org.owner.session
      })
      expect(answer.status).toBe(404)
      expect(codeOf(answer)).toBe('REQUEST_INVALID')
    }
  })

  it('removed the token and env set command lines', () => {
    for (const args of [
      ['token', 'create', '--data', '/tmp/x'],
      ['env', 'set', '--data', '/tmp/x']
    ]) {
      const run = spawnSync('bun', [MAIN, ...args], { encoding: 'utf8' })
      expect(run.status).toBe(2)
      expect(run.stderr).toContain('usage')
      expect(run.stderr).not.toContain('token create')
    }
  })

  it('sends Part-Session-Clear on AUTH_REQUIRED from GET .../commands and byte routes', async () => {
    /** Fixture with an expired/unknown session token. */
    const org = await Org.open()
    open.push(org)
    /** Invalid session id. */
    const stale = 'stale-session-id'

    const listing = await org.h.request('GET', '/commands', undefined, {
      session: stale,
      origin: CONSOLE
    })
    expect(listing.status).toBe(401)
    expect(codeOf(listing)).toBe('AUTH_REQUIRED')
    expect(listing.headers.get('part-session-clear')).toBe('1')

    const avatar = await org.h.request(
      'GET',
      `/avatars/${org.owner.id}/sha256-${'A'.repeat(43)}`,
      undefined,
      { session: stale, origin: null }
    )
    expect(avatar.status).toBe(401)
    expect(codeOf(avatar)).toBe('AUTH_REQUIRED')
    expect(avatar.headers.get('part-session-clear')).toBe('1')
  })
})
