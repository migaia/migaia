import { afterEach, describe, expect, it } from 'vitest'
import { blueprintArtifact, codeOf, key, Org } from './org.ts'

/** Fixtures to close. */
const open: Org[] = []

afterEach(async () => {
  for (const org of open.splice(0)) await org.close()
})

/** Fixture with a manifest. */
async function fixture() {
  const org = await Org.open()
  open.push(org)
  await org.manifest()
  return org
}

/** Checkpoint entries of the draft timeline, oldest first. */
async function checkpoints(org: Org): Promise<any[]> {
  return (
    await org.read('draft.history', { project: 'site', filter: { kinds: ['checkpoint'] } })
  ).items.toReversed()
}

/** Artifact replacing `home` with a node of `tag`. */
async function change(org: Org, tag: string) {
  const draft = await org.draft('site')
  const base = draft.blueprints.find((entry: { id: string }) => entry.id === 'home')?.hash ?? null
  return blueprintArtifact('home', base, { tag })
}

describe('checkpoints and labels', () => {
  it('records save and named checkpoints sharing content blocks', async () => {
    const org = await fixture()
    await org.save('site', [await change(org, 'ui.box@1')])
    await org.save('site', [await change(org, 'ui.text@1')], {
      note: { title: '第二次', changeType: 'content', tags: ['首页'] }
    })
    await org.save('site', [])
    const saves = await checkpoints(org)
    expect(saves.map((entry) => entry.origin)).toEqual(['save', 'save'])
    expect(saves[1].note).toMatchObject({ title: '第二次', changeType: 'content', tags: ['首页'] })
    const draft = await org.draft('site')
    const named = await org.ok('draft.checkpoint', {
      project: 'site',
      expectedVersion: draft.version,
      label: '上线前',
      note: { title: 'release' }
    })
    const blocks = (await org.keys('w/shop/p/site/content/')).length
    await org.ok('draft.checkpoint', {
      project: 'site',
      expectedVersion: draft.version,
      label: '上线前-2',
      note: { title: 'again' }
    })
    expect((await org.keys('w/shop/p/site/content/')).length).toBe(blocks)
    const taken = await org.cmd('draft.checkpoint', {
      idempotencyKey: key(),
      project: 'site',
      expectedVersion: draft.version,
      label: '上线前',
      note: { title: 'dup' }
    })
    expect(codeOf(taken)).toBe('VERSION_LABEL_TAKEN')
    const all = await checkpoints(org)
    expect(all.map((entry) => entry.origin)).toEqual(['save', 'save', 'named', 'named'])
    expect(all[2]).toMatchObject({ label: '上线前', ref: named.checkpoint })
    const byLabel = await org.read('draft.diff', {
      project: 'site',
      from: 'label:上线前',
      to: named.checkpoint
    })
    expect(byLabel.diff.blueprints).toEqual([])
  })

  it('saves with a label in one transaction and refuses a taken label or a missing title', async () => {
    const org = await fixture()
    const first = await org.save('site', [await change(org, 'ui.box@1')], {
      label: '上线前',
      note: { title: 'first' }
    })
    expect(first.checkpoint).toMatch(/^checkpoint:/)
    const version = (await org.draft('site')).version
    const taken = await org.cmd('draft.save', {
      idempotencyKey: key(),
      project: 'site',
      expectedVersion: version,
      artifacts: [await change(org, 'ui.text@1')],
      label: '上线前',
      note: { title: 'x' }
    })
    expect(codeOf(taken)).toBe('VERSION_LABEL_TAKEN')
    expect((await org.draft('site')).version).toBe(version)
    const untitled = await org.cmd('draft.save', {
      idempotencyKey: key(),
      project: 'site',
      expectedVersion: version,
      artifacts: [await change(org, 'ui.text@1')],
      label: 'new'
    })
    expect(codeOf(untitled)).toBe('VERSION_NOTE_INVALID')
    const plain = await org.save('site', [await change(org, 'ui.text@1')])
    expect(plain.checkpoint).toBeUndefined()
    expect(
      codeOf(
        await org.cmd('draft.checkpoint', {
          idempotencyKey: key(),
          project: 'site',
          expectedVersion: version + 1,
          note: { title: 'x' }
        })
      )
    ).toBe('COMMAND_INPUT_INVALID')
  })

  it('enforces note schema limits before the per-command title rule', async () => {
    const org = await fixture()
    const draft = await org.draft('site')
    const base = {
      idempotencyKey: key(),
      project: 'site',
      expectedVersion: draft.version,
      label: 'a'
    }
    const cases: [Record<string, unknown>, string][] = [
      [{ title: 'x'.repeat(121) }, 'note.title'],
      [{ title: 't', changeType: 'perf' }, 'note.changeType'],
      [{ title: 't', author: 'me' }, 'note.author']
    ]
    for (const [note, path] of cases) {
      const answer = await org.cmd('draft.checkpoint', { ...base, idempotencyKey: key(), note })
      expect(codeOf(answer)).toBe('COMMAND_INPUT_INVALID')
      expect(answer.body.issues[0].path).toBe(path)
    }
    expect(
      codeOf(await org.cmd('draft.checkpoint', { ...base, idempotencyKey: key(), note: {} }))
    ).toBe('VERSION_NOTE_INVALID')
    expect(
      codeOf(
        await org.cmd('draft.checkpoint', {
          ...base,
          idempotencyKey: key(),
          note: { title: 't', authorKind: 'agent' }
        })
      )
    ).toBe('PROVENANCE_FORBIDDEN')
    await org.ok('draft.checkpoint', {
      ...base,
      note: { title: '标'.repeat(120), tags: ['首页', '首页', 'a'] }
    })
    const named = (await checkpoints(org)).at(-1)
    expect(named.note.tags).toEqual(['首页', 'a'])
  })
})
