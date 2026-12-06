import { afterEach, describe, expect, it } from 'vitest'
import { codeOf, key, Org } from './org.ts'

/** Fixtures to close. */
const open: Org[] = []

afterEach(async () => {
  for (const org of open.splice(0)) await org.close()
})

describe('history filters and annotations', () => {
  it('pages filtered history without gaps and indexes annotation tags', async () => {
    const org = await Org.open()
    open.push(org)
    const agent = await org.agent([{ scope: { workspace: 'shop' }, access: 'write' }])
    /** Expected events, oldest first. */
    const events: { tag: string; type: string; agent: boolean }[] = []
    for (let index = 0; index < 30; index += 1) {
      const tag = index % 3 === 0 ? 'a' : index % 3 === 1 ? 'a/b' : 'c'
      const type = index % 2 === 0 ? 'fix' : 'content'
      const useAgent = index % 4 === 0
      const draft = await org.draft('site')
      await org.ok(
        'draft.checkpoint',
        {
          project: 'site',
          expectedVersion: draft.version,
          label: `l${index}`,
          note: { title: `n${index}`, tags: [tag], changeType: type }
        },
        useAgent ? { bearer: agent.token } : org.owner.session
      )
      events.push({ tag, type, agent: useAgent })
    }
    /** Reads every page of a filter. */
    const all = async (filter: Record<string, unknown>) => {
      const items: any[] = []
      let cursor: string | undefined
      for (;;) {
        const page = await org.read('draft.history', {
          project: 'site',
          filter,
          limit: 4,
          ...(cursor === undefined ? {} : { cursor })
        })
        expect(page.items.length).toBeLessThanOrEqual(4)
        items.push(...page.items)
        if (page.next === undefined) break
        cursor = page.next
      }
      return items
    }
    const byTag = await all({ tags: ['a'] })
    expect(byTag.map((item) => item.note.title)).toEqual(
      events
        .map((event, index) => ({ ...event, index }))
        .filter((event) => event.tag === 'a')
        .map((event) => `n${event.index}`)
        .toReversed()
    )
    expect((await all({ changeTypes: ['fix'] })).length).toBe(15)
    expect((await all({ authorKinds: ['agent'] })).length).toBe(
      events.filter((e) => e.agent).length
    )
    expect((await all({ authors: [agent.id] })).length).toBe(events.filter((e) => e.agent).length)
    expect(codeOf(await org.cmd('draft.history', { project: 'site', limit: 201 }))).toBe(
      'COMMAND_INPUT_INVALID'
    )
    await org.ok('history.annotate', {
      project: 'site',
      ref: 'label:l1',
      annotation: { text: 'reviewed', tags: ['已评审'] }
    })
    await org.ok(
      'history.annotate',
      { project: 'site', ref: 'label:l1', annotation: { tags: ['agent-ok'] } },
      { bearer: agent.token }
    )
    const reviewed = await all({ tags: ['已评审'] })
    expect(reviewed).toHaveLength(1)
    expect(reviewed[0].tags).toEqual(['a/b', '已评审', 'agent-ok'])
    expect(reviewed[0].note.tags).toEqual(['a/b'])
    expect(reviewed[0].annotations).toHaveLength(2)
    expect(
      codeOf(
        await org.cmd('history.annotate', {
          idempotencyKey: key(),
          project: 'site',
          ref: 'label:l1',
          annotation: {}
        })
      )
    ).toBe('VERSION_NOTE_INVALID')
    expect(
      codeOf(
        await org.cmd('history.annotate', {
          idempotencyKey: key(),
          project: 'site',
          ref: 'label:none',
          annotation: { text: 'x' }
        })
      )
    ).toBe('VERSION_NOT_FOUND')
  })
})
