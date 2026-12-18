import { afterEach, describe, expect, it } from 'vitest'
import { DeliveryBuildService } from '../src/build/index.ts'
import { DeliveryKey } from '../src/build/records.ts'
import { prefixOf, type IProjectRef } from '../src/project-core.ts'
import { codeOf, key, Org } from './org.ts'

/** Fixtures to close. */
const open: Org[] = []

afterEach(async () => {
  for (const org of open.splice(0)) await org.close()
})

/** Deterministic build runner emitting a minimal static artifact bundle. */
async function staticBuildRunner(): Promise<{
  readonly artifactBytes: Uint8Array
  readonly logs: readonly string[]
}> {
  return { artifactBytes: new TextEncoder().encode('bundle-prod-v1'), logs: ['ok'] }
}

/** Seeds one published build artifact on `env` for `site`. */
async function seedArtifact(org: Org, env: 'dev' | 'staging' | 'prod') {
  const ref: IProjectRef = { tenant: org.tenant, workspace: 'shop', project: 'site' }
  const delivery = new DeliveryBuildService(org.h.store)
  const build = await delivery.enqueueBuild(ref, {
    rev: 0,
    actor: org.owner.id,
    now: '2026-11-26T00:00:00.000Z',
    runner: staticBuildRunner
  })
  const move = await delivery.publishToEnv(
    ref,
    env,
    build.id,
    org.owner.id,
    '2026-11-26T00:00:01.000Z'
  )
  return { ref, build, move }
}

describe('environment public read', () => {
  it('is set by release.setPublicRead and controls anonymous artifact reads', async () => {
    const org = await Org.open()
    open.push(org)
    await seedArtifact(org, 'prod')
    const path = `/t/${org.tenant}/w/shop/p/site/env/prod/artifact`
    expect((await org.h.request('GET', path, undefined, { origin: null })).status).toBe(401)
    expect(
      await org.ok('release.setPublicRead', { project: 'site', env: 'prod', public: true })
    ).toEqual({ env: 'prod', public: true })
    const read = await org.h.request('GET', path, undefined, { origin: null })
    expect(read.status).toBe(200)
    expect(read.text).toBe('bundle-prod-v1')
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
  })

  it('guards envArtifactRead against deleted projects and missing artifact bytes', async () => {
    const org = await Org.open()
    open.push(org)
    const { ref, move } = await seedArtifact(org, 'prod')
    await org.ok('release.setPublicRead', { project: 'site', env: 'prod', public: true })
    const path = `/t/${org.tenant}/w/shop/p/site/env/prod/artifact`

    await org.ok('org.deleteProject', { project: 'site', confirm: 'site' })
    const deletedRead = await org.h.request('GET', path, undefined, { origin: null })
    expect(deletedRead.status).toBe(404)
    expect(codeOf(deletedRead)).toBe('SCOPE_NOT_FOUND')

    await org.ok('org.restoreProject', { project: 'site' })
    await org.h.store.kv.removeBytes(DeliveryKey.artifact(prefixOf(ref), move.artifactHash))
    const missingBytes = await org.h.request('GET', path, undefined, { origin: null })
    expect(missingBytes.status).toBe(404)
    expect(codeOf(missingBytes)).toBe('ARTIFACT_NOT_FOUND')
  })
})
