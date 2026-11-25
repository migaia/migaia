import { afterEach, describe, expect, it } from 'vitest'
import { StoreKey } from '../src/text.ts'
import { blueprintArtifact, codeOf, key, NOTE, Org } from './org.ts'

/** Fixtures to close. */
const open: Org[] = []

afterEach(async () => {
  for (const org of open.splice(0)) await org.close()
})

describe('environment public read', () => {
  it('is set by release.setPublicRead and controls anonymous snapshot reads', async () => {
    const org = await Org.open()
    open.push(org)
    await org.manifest()
    await org.save('site', [blueprintArtifact('home', null)])
    await org.ok('release.publish', { project: 'site', env: 'dev', note: NOTE })
    await org.ok('release.promote', { project: 'site', from: 'dev', to: 'prod', note: NOTE })
    const path = `/t/${org.tenant}/w/shop/p/site/env/prod/snapshot`
    expect((await org.h.request('GET', path, undefined, { origin: null })).status).toBe(401)
    expect(
      await org.ok('release.setPublicRead', { project: 'site', env: 'prod', public: true })
    ).toEqual({ env: 'prod', public: true })
    const read = await org.h.request('GET', path, undefined, { origin: null })
    expect(read.status).toBe(200)
    const state = await org.h.store.kv.json(`t/${org.tenant}/w/shop/p/site/catalog-state`)
    const audits = (await org.keys('audit/')).length
    await org.ok('release.setPublicRead', { project: 'site', env: 'prod', public: true })
    expect(await org.h.store.kv.json(`t/${org.tenant}/w/shop/p/site/catalog-state`)).toEqual(state)
    expect((await org.keys('audit/')).length).toBe(audits + 1)
    const writer = await org.member('w@x.io', [{ scope: { workspace: 'shop' }, access: 'write' }])
    expect(
      codeOf(
        await org.cmd(
          'release.setPublicRead',
          { idempotencyKey: key(), project: 'site', env: 'prod', public: false },
          writer.session
        )
      )
    ).toBe('AUTH_FORBIDDEN')
    const agent = await org.agent([{ scope: { workspace: 'shop' }, access: 'write' }])
    expect(
      codeOf(
        await org.cmd(
          'release.setPublicRead',
          { idempotencyKey: key(), project: 'site', env: 'prod', public: false },
          { bearer: agent.token }
        )
      )
    ).toBe('COMMAND_AGENT_FORBIDDEN')
    await org.ok('release.setPublicRead', { project: 'site', env: 'prod', public: false })
    expect((await org.h.request('GET', path, undefined, { origin: null })).status).toBe(401)
    expect(
      (await org.read('release.history', { project: 'site', env: 'prod' })).items
    ).toHaveLength(1)
  })

  it('guards envSnapshot against deleted projects and missing snapshot bytes', async () => {
    /** Fixture with public prod snapshot. */
    const org = await Org.open()
    open.push(org)
    await org.manifest()
    await org.save('site', [blueprintArtifact('home', null)])
    const published = await org.ok('release.publish', { project: 'site', env: 'prod', note: NOTE })
    await org.ok('release.setPublicRead', { project: 'site', env: 'prod', public: true })
    const path = `/t/${org.tenant}/w/shop/p/site/env/prod/snapshot`

    // Soft-deleted project must not be served publicly.
    await org.ok('org.deleteProject', { project: 'site', confirm: 'site' })
    const deletedRead = await org.h.request('GET', path, undefined, { origin: null })
    expect(deletedRead.status).toBe(404)
    expect(codeOf(deletedRead)).toBe('SCOPE_NOT_FOUND')

    // Restoring project, then removing snapshot bytes -> 404 SNAPSHOT_UNKNOWN (never 200 empty body).
    await org.ok('org.restoreProject', { project: 'site' })
    await org.h.store.kv.removeBytes(
      StoreKey.p.snapshot(
        StoreKey.projectScope(org.tenant, 'shop', 'site'),
        published.release.snapshot
      )
    )
    const missingBytes = await org.h.request('GET', path, undefined, { origin: null })
    expect(missingBytes.status).toBe(404)
    expect(codeOf(missingBytes)).toBe('SNAPSHOT_UNKNOWN')
  })
})
