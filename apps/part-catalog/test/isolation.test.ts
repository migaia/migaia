import { commandCatalog } from '@migaia/part-contract/commands'
import { afterEach, describe, expect, it } from 'vitest'
import { blueprintArtifact, codeOf, key, NOTE, Org } from './org.ts'

/** Fixtures to close. */
const open: Org[] = []

afterEach(async () => {
  for (const org of open.splice(0)) await org.close()
})

/** Body without the request-specific parts (none are sent today; kept for comparison). */
function bodyOf(answer: { text: string }): string {
  return answer.text
}

describe('tenant isolation, visibility and exits', () => {
  it('answers foreign and missing scopes identically and writes nothing into them', async () => {
    const acme = await Org.open()
    open.push(acme)
    await acme.manifest()
    await acme.save('site', [blueprintArtifact('home', null)])
    /** A second tenant owner in the same service. */
    const globex = await acme.h.signup('g@x.io', 'G')
    const before = JSON.stringify(await acme.h.store.kv.scan(`t/${acme.tenant}/`))
    const project = commandCatalog().filter((entry) => entry.level === 'project')
    for (const entry of project) {
      const input = { idempotencyKey: key(), project: 'site', expectedVersion: 0, note: NOTE }
      const foreign = await acme.h.call(entry.name, input, {
        session: globex.session,
        tenant: acme.tenant,
        workspace: 'shop'
      })
      const missing = await acme.h.call(entry.name, input, {
        session: globex.session,
        tenant: 'nobody',
        workspace: 'shop'
      })
      expect(codeOf(foreign)).toBe('SCOPE_NOT_FOUND')
      expect(bodyOf(foreign)).toBe(bodyOf(missing))
    }
    for (const path of ['drafts/m/x.js', 'assets/sha256-' + 'A'.repeat(43)]) {
      const foreign = await acme.h.request(
        'GET',
        `/t/${acme.tenant}/w/shop/p/site/${path}`,
        undefined,
        { session: globex.session }
      )
      const missing = await acme.h.request('GET', `/t/nobody/w/shop/p/site/${path}`, undefined, {
        session: globex.session
      })
      expect(codeOf(foreign)).toBe('SCOPE_NOT_FOUND')
      expect(foreign.text).toBe(missing.text)
    }
    expect(JSON.stringify(await acme.h.store.kv.scan(`t/${acme.tenant}/`))).toBe(before)
    expect(await acme.h.store.kv.scan('t/nobody/')).toEqual([])
    for (const entry of await acme.h.store.kv.scan(''))
      expect(
        entry.key.startsWith('t/') || entry.key.startsWith('id/') || entry.key.startsWith('purge/')
      ).toBe(true)
    const nothing = await acme.cmd('draft.get', { project: 'nothing' })
    const secret = await acme.member('s@x.io')
    const hidden = await acme.cmd('draft.get', { project: 'site' }, secret.session)
    expect(codeOf(hidden)).toBe('SCOPE_NOT_FOUND')
    expect(hidden.text).toBe(
      (await acme.cmd('draft.get', { project: 'nothing' }, secret.session)).text
    )
    expect(codeOf(nothing)).toBe('SCOPE_NOT_FOUND')
    expect(
      (
        await acme.h.request(
          'POST',
          `/t/${acme.tenant}/w/shop/cmd/draft.get`,
          { input: { project: 'site' } },
          { origin: null }
        )
      ).status
    ).toBe(401)
  })

  it('pairs every contract command with a handler and lists invalidations', async () => {
    const org = await Org.open()
    open.push(org)
    const listed = await org.h.request('GET', `/t/${org.tenant}/w/shop/commands`, undefined, {
      session: org.owner.session
    })
    const names = (listed.body.commands as { name: string }[]).map((entry) => entry.name)
    expect(names).toContain('draft.save')
    expect(names).toContain('asset.replace')
    const save = (listed.body.commands as { name: string; invalidates?: unknown }[]).find(
      (entry) => entry.name === 'draft.save'
    )
    expect(save?.invalidates).toEqual(
      commandCatalog().find((entry) => entry.name === 'draft.save')?.invalidates
    )
    const viaCommand = await org.read('commands.list', {})
    expect(viaCommand.commands.map((entry: { name: string }) => entry.name)).toEqual(names)
  })

  it('serializes same-scope writes with optimistic versions', async () => {
    const org = await Org.open()
    open.push(org)
    await org.manifest()
    const saves = await Promise.all(
      [0, 1].map(() =>
        org.cmd('draft.save', {
          idempotencyKey: key(),
          project: 'site',
          expectedVersion: 0,
          artifacts: [blueprintArtifact('home', null)]
        })
      )
    )
    expect(saves.map((answer) => answer.status).sort()).toEqual([200, 409])
    const draft = await org.draft('site')
    const labels = await Promise.all(
      [0, 1].map(() =>
        org.cmd('draft.checkpoint', {
          idempotencyKey: key(),
          project: 'site',
          expectedVersion: draft.version,
          label: 'same',
          note: NOTE
        })
      )
    )
    expect(labels.map((answer) => codeOf(answer) ?? 'ok').sort()).toEqual([
      'VERSION_LABEL_TAKEN',
      'ok'
    ])
    expect(org.h.service.engine.queuedScopes).toBe(0)
  })

  it('enforces the agent allow list before permissions and server-side provenance', async () => {
    const org = await Org.open()
    open.push(org)
    await org.manifest()
    const agent = await org.agent([{ scope: { workspace: 'shop' }, access: 'write' }])
    const bot = { bearer: agent.token }
    expect(
      codeOf(
        await org.cmd('org.createProject', { idempotencyKey: key(), id: 'x', title: 'x' }, bot)
      )
    ).toBe('COMMAND_AGENT_FORBIDDEN')
    await org.ok(
      'draft.save',
      {
        project: 'site',
        expectedVersion: 0,
        artifacts: [
          blueprintArtifact('home', null, {
            tag: 'ui.box@1',
            facets: { props: { authorKind: 'x' } }
          })
        ]
      },
      bot
    )
    expect(
      codeOf(
        await org.cmd('draft.save', {
          idempotencyKey: key(),
          project: 'site',
          expectedVersion: 1,
          artifacts: [],
          provenance: { authorKind: 'human' }
        })
      )
    ).toBe('PROVENANCE_FORBIDDEN')
    expect(
      codeOf(
        await org.cmd(
          'draft.save',
          {
            idempotencyKey: key(),
            project: 'site',
            expectedVersion: 1,
            artifacts: [],
            provenance: { model: 'x' }
          },
          bot
        )
      )
    ).toBe('COMMAND_INPUT_INVALID')
    const audit = await org.read('audit.list', { source: 'agent' })
    expect(
      audit.items.some(
        (item: { command?: string; outcome: string }) =>
          item.command === 'draft.save' && item.outcome === 'ok'
      )
    ).toBe(true)
  })
})
