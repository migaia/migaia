import { afterEach, describe, expect, it } from 'vitest'
import { codeOf, fileChange, key, NOTE, Org } from './org.ts'

/** Fixtures to close. */
const open: Org[] = []

afterEach(async () => {
  for (const org of open.splice(0)) await org.close()
})

/** Replaces `pages/home.json` with a document carrying `title`. */
function setHome(org: Org, title: string, project = 'site') {
  return org.save(project, [fileChange('pages/home.json', JSON.stringify({ title }))])
}

/** Current hash of `pages/home.json` in `site`'s draft. */
async function homeHash(org: Org): Promise<string | undefined> {
  const draft = await org.draft('site')
  return (draft.files as { path: string; hash: string }[]).find((f) => f.path === 'pages/home.json')
    ?.hash
}

describe('restore, diff and retention', () => {
  it('restores environments and backups without moving pointers', async () => {
    const org = await Org.open()
    open.push(org)
    await setHome(org, 'v1')
    const hashV1 = await homeHash(org)
    await org.ok('release.publish', { project: 'site', env: 'dev', note: NOTE })
    await org.ok('release.promote', { project: 'site', from: 'dev', to: 'prod', note: NOTE })
    await setHome(org, 'v2')
    const hashV2 = await homeHash(org)
    expect(hashV2).not.toBe(hashV1)
    const draft = await org.draft('site')
    const restored = await org.ok('draft.restore', {
      project: 'site',
      expectedVersion: draft.version,
      ref: 'env:prod',
      note: { title: 'back' }
    })
    // The saved draft equals its last checkpoint, so no backup is needed.
    expect(restored.backup).toBeUndefined()
    expect(restored.restore).toMatch(/^checkpoint:/)
    expect(await homeHash(org)).toBe(hashV1)
    const timeline = (await org.read('draft.history', { project: 'site' })).items
    expect(timeline[0]).toMatchObject({ origin: 'restore', note: { changeType: 'revert' } })
    expect(timeline[0].from).toMatch(/^release:|^checkpoint:/)
    expect(timeline[1]).toMatchObject({ origin: 'save' })
    const saved = timeline[1].ref as string
    const again = await org.ok('draft.restore', {
      project: 'site',
      expectedVersion: restored.draftVersion,
      ref: saved,
      note: { title: 'undo' }
    })
    expect(await homeHash(org)).toBe(hashV2)
    expect(again.restore).toMatch(/^checkpoint:/)
    const diff = await org.read('draft.diff', { project: 'site', from: saved, to: 'env:prod' })
    expect(diff.diff.entries.map((e: { path: string }) => e.path)).toEqual(['pages/home.json'])
    expect(
      (await org.read('draft.diff', { project: 'site', from: 'env:prod', to: 'env:prod' })).diff
        .entries
    ).toEqual([])
    await org.project('other')
    await setHome(org, 'other-v1', 'other')
    const foreign = (
      await org.read('draft.history', { project: 'other', filter: { kinds: ['checkpoint'] } })
    ).items[0].ref
    const missing = await org.cmd('draft.restore', {
      idempotencyKey: key(),
      project: 'site',
      expectedVersion: again.draftVersion,
      ref: foreign,
      note: NOTE
    })
    const unknown = await org.cmd('draft.restore', {
      idempotencyKey: key(),
      project: 'site',
      expectedVersion: again.draftVersion,
      ref: 'checkpoint:sha256-' + 'C'.repeat(43),
      note: NOTE
    })
    expect(codeOf(missing)).toBe('VERSION_NOT_FOUND')
    expect(missing.body.error).toEqual(unknown.body.error)
    const state = await org.read('draft.get', { project: 'site' })
    expect(state.draft.environments).toMatchObject({
      dev: expect.any(String),
      prod: expect.any(String)
    })
  })

  it('keeps the last N save checkpoints plus referenced ones', async () => {
    const org = await Org.open()
    open.push(org)
    await org.ok('org.updateProject', {
      project: 'site',
      expectedVersion: 1,
      settings: { saveRetention: 3 }
    })
    for (let index = 0; index < 6; index += 1) await setHome(org, `v${index}`)
    const saves = (
      await org.read('draft.history', { project: 'site', filter: { origins: ['save'] } })
    ).items
    expect(saves).toHaveLength(3)
    const gone = await org.cmd('draft.restore', {
      idempotencyKey: key(),
      project: 'site',
      expectedVersion: (await org.draft('site')).version,
      ref: 'checkpoint:sha256-' + 'D'.repeat(43),
      note: NOTE
    })
    expect(codeOf(gone)).toBe('VERSION_NOT_FOUND')
  })
})
