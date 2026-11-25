import { afterEach, describe, expect, it } from 'vitest'
import { blueprintArtifact, codeOf, key, NOTE, Org } from './org.ts'

/** Fixtures to close. */
const open: Org[] = []

afterEach(async () => {
  for (const org of open.splice(0)) await org.close()
})

/** Replaces `home` with a node of `tag`. */
async function setHome(org: Org, tag: string, project = 'site') {
  const draft = await org.draft(project)
  const base = draft.blueprints.find((entry: { id: string }) => entry.id === 'home')?.hash ?? null
  return org.save(project, [blueprintArtifact('home', base, { tag })])
}

/** Tag of the draft's `home` root. */
async function homeTag(org: Org): Promise<string> {
  return (await org.read('blueprint.get', { project: 'site', id: 'home' })).blueprint.root.tag
}

describe('restore, diff and retention', () => {
  it('restores environments and backups without moving pointers', async () => {
    const org = await Org.open()
    open.push(org)
    await org.manifest()
    await setHome(org, 'ui.box@1')
    await org.ok('release.publish', { project: 'site', env: 'dev', note: NOTE })
    await org.ok('release.promote', { project: 'site', from: 'dev', to: 'prod', note: NOTE })
    await setHome(org, 'ui.text@1')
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
    expect(await homeTag(org)).toBe('ui.box@1')
    const timeline = (await org.read('draft.history', { project: 'site' })).items
    expect(timeline[0]).toMatchObject({ origin: 'restore', note: { changeType: 'revert' } })
    expect(timeline[0].from).toMatch(/^snapshot:|^checkpoint:/)
    expect(timeline[1]).toMatchObject({ origin: 'save' })
    const saved = timeline[1].ref as string
    const again = await org.ok('draft.restore', {
      project: 'site',
      expectedVersion: restored.draftVersion,
      ref: saved,
      note: { title: 'undo' }
    })
    expect(await homeTag(org)).toBe('ui.text@1')
    expect(again.restore).toMatch(/^checkpoint:/)
    const diff = await org.read('draft.diff', { project: 'site', from: saved, to: 'env:prod' })
    expect(diff.diff.blueprints).toEqual(['home'])
    expect(
      (await org.read('draft.diff', { project: 'site', from: 'env:prod', to: 'env:prod' })).diff
        .blueprints
    ).toEqual([])
    await org.project('other')
    await org.manifest('other')
    await setHome(org, 'ui.box@1', 'other')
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
    await org.manifest()
    await org.ok('org.updateProject', {
      project: 'site',
      expectedVersion: 1,
      settings: { saveRetention: 3 }
    })
    const tags = ['ui.box@1', 'ui.text@1']
    for (let index = 0; index < 6; index += 1) await setHome(org, tags[index % 2] as string)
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
