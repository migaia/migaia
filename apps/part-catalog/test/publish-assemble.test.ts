import { checkDelivery, parseSnapshot } from '@migaia/part-contract'
import { afterEach, describe, expect, it } from 'vitest'
import { blueprintArtifact, codeOf, key, NOTE, Org } from './org.ts'

/** Fixtures to close. */
const open: Org[] = []

afterEach(async () => {
  for (const org of open.splice(0)) await org.close()
})

/** Fixture with one draft blueprint `home`. */
async function fixture() {
  const org = await Org.open()
  open.push(org)
  return org
}

/** Publishes the draft (or `from`) to an environment. */
function publish(org: Org, env: string, extra: Record<string, unknown> = {}) {
  return org.cmd('release.publish', {
    idempotencyKey: key(),
    project: 'site',
    env,
    note: NOTE,
    ...extra
  })
}

describe('assembled publish', () => {
  it('refuses without a manifest and assembles a deliverable snapshot from the draft', async () => {
    const org = await fixture()
    expect(codeOf(await publish(org, 'dev'))).toBe('MANIFEST_MISSING')
    await org.manifest()
    await org.save('site', [blueprintArtifact('home', null)])
    const published = await publish(org, 'dev')
    expect(published.status).toBe(200)
    const release = published.body.output.release
    expect(release).toMatchObject({ kind: 'publish', env: 'dev', sequence: 1 })
    const bytes = (await org.h.request(
      'GET',
      `/t/${org.tenant}/w/shop/p/site/env/dev/snapshot`,
      undefined,
      { session: org.owner.session }
    )) as { status: number; text: string }
    expect(bytes.status).toBe(200)
    const snapshot = parseSnapshot(new TextEncoder().encode(bytes.text))
    expect(snapshot.blueprints.map((blueprint) => blueprint.id)).toEqual(['home'])
    expect(
      checkDelivery(snapshot, {
        format: 1,
        build: 'test',
        definitions: ['ui.box@1', 'ui.text@1'],
        renderers: ['dom']
      }).ok
    ).toBe(true)
    const meta = await org.h.store.kv.json<{ fromCheckpoint?: string }>(
      `t/${org.tenant}/w/shop/p/site/snapshot-meta/${release.snapshot}`
    )
    expect(meta?.fromCheckpoint).toMatch(/^checkpoint:/)
    const history = await org.read('release.history', { project: 'site', env: 'dev' })
    expect(history.items).toHaveLength(1)
    expect(history.items[0].note.author).toBe(org.owner.id)
  })

  it('rejects missing definitions and stores without moving the pointer', async () => {
    const org = await fixture()
    await org.manifest()
    // Saving checks rules against the manifest descriptors, so the missing part comes from a later
    // manifest that no longer declares it.
    await org.save('site', [blueprintArtifact('home', null, { tag: 'ui.text@1' })])
    await org.manifest('site', [{ kind: 'part', id: 'ui.box@1' }])
    const rejected = await publish(org, 'dev')
    expect(codeOf(rejected)).toBe('PUBLISH_REJECTED')
    expect(rejected.body.missing).toEqual(['ui.text@1'])
    expect(await org.keys('w/shop/p/site/env/')).toEqual([])
    expect(await org.keys('w/shop/p/site/snapshot-meta/')).toEqual([])
  })

  it('moves pointers by reference, keeps history newest first and refuses agents', async () => {
    const org = await fixture()
    await org.manifest()
    await org.save('site', [blueprintArtifact('home', null)])
    const first = (await publish(org, 'dev')).body.output.release.snapshot
    const uploaded = await org.snapshot('site', [
      { id: 'home', version: 1, root: { tag: 'ui.box@1' } }
    ])
    const moved = await publish(org, 'dev', { from: `snapshot:${uploaded}` })
    expect(moved.body.output.release.snapshot).toBe(uploaded)
    expect(
      await org.h.store.kv.json(`t/${org.tenant}/w/shop/p/site/snapshot-meta/${uploaded}`)
    ).not.toHaveProperty('fromCheckpoint')
    const back = await org.cmd('release.rollback', {
      idempotencyKey: key(),
      project: 'site',
      env: 'dev',
      to: 'release:dev@1',
      note: NOTE
    })
    expect(back.body.output.release.snapshot).toBe(first)
    const promoted = await org.cmd('release.promote', {
      idempotencyKey: key(),
      project: 'site',
      from: 'dev',
      to: 'staging',
      note: NOTE
    })
    expect(promoted.body.output.release).toMatchObject({ env: 'staging', snapshot: first })
    const history = await org.read('release.history', { project: 'site', env: 'dev' })
    expect(history.items.map((item: { sequence: number }) => item.sequence)).toEqual([3, 2, 1])
    const agent = await org.agent([{ scope: { workspace: 'shop' }, access: 'write' }])
    expect(
      codeOf(
        await publish(org, 'dev', {}).then(() =>
          org.cmd(
            'release.publish',
            { idempotencyKey: key(), project: 'site', env: 'dev', note: NOTE },
            { bearer: agent.token }
          )
        )
      )
    ).toBe('COMMAND_AGENT_FORBIDDEN')
    expect(codeOf(await publish(org, 'dev', { from: 'snapshot:sha256-' + 'B'.repeat(43) }))).toBe(
      'VERSION_NOT_FOUND'
    )
  })

  it('applies workspace ruleSeverity overrides during assembled release.publish', async () => {
    /** Fixture with a blueprint that triggers adjustable aria.idref-exists. */
    const org = await fixture()
    await org.manifest()
    await org.ok('org.setRuleSeverity', { rule: 'aria.idref-exists', severity: 'off' })
    await org.save('site', [
      blueprintArtifact('home', null, {
        tag: 'ui.box@1',
        facets: { aria: { labelledby: 'missing-id' } }
      })
    ])

    // With aria.idref-exists set to 'off', assembled publish must succeed.
    const okPublish = await publish(org, 'dev')
    expect(okPublish.status).toBe(200)

    // Escalating aria.idref-exists back to 'error' must reject assembled publish.
    await org.ok('org.setRuleSeverity', { rule: 'aria.idref-exists', severity: 'error' })
    const badPublish = await publish(org, 'dev')
    expect(badPublish.status).toBe(422)
    expect(codeOf(badPublish)).toBe('PUBLISH_REJECTED')
  })
})
