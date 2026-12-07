/**
 * People and the agent of a hosted project see each other: a member points the agent at an address
 * (`POST …/agent/focus`) and the hosted MCP `graph_focus` returns it with its impact; each MCP tool
 * call the agent makes appears in the project's activity feed (`GET …/agent/activity`), read from a
 * cursor so an editor only takes what is new. Another project sees neither.
 */
import { afterEach, describe, expect, it } from 'vitest'
import { Org } from './org.ts'
import { CONSOLE } from './identity/harness.ts'

/** Open catalog fixtures closed after each test. */
const open: Org[] = []

afterEach(async () => {
  for (const org of open.splice(0)) await org.close()
})

/** Project files pushed into the tree. */
const FILES = [
  { path: 'part.project.json', content: JSON.stringify({ org: 'acme', project: 'site' }) },
  {
    path: 'parts/hero/index.tsx',
    content:
      "import { definePart } from '@migaia/part-host'\nexport default definePart({ component: 'Hero', props: { title: 'string' }, events: [] })\nexport function Hero() { return null }\n"
  },
  {
    path: 'pages/home.json',
    content: JSON.stringify({
      id: 'home',
      route: '/',
      root: { id: 'hero-1', part: 'hero', props: { title: 'Hi' } }
    })
  }
] as const

/** Activity feed answer. */
type IActivity = {
  readonly cursor: number
  readonly items: readonly { readonly tool: string; readonly addresses: readonly string[] }[]
}

/** Result text of MCP tool `name` called with `args` as `session` on the project at `base`. */
async function callTool(
  org: Org,
  base: string,
  session: string,
  name: string,
  args: Record<string, unknown> = {}
): Promise<Record<string, unknown>> {
  /** Answer. */
  const answer = await org.h.request(
    'POST',
    `${base}/mcp`,
    { jsonrpc: '2.0', id: name, method: 'tools/call', params: { name, arguments: args } },
    { session }
  )
  /** Tool result. */
  const result = answer.body.result as { readonly content: readonly { readonly text: string }[] }
  return JSON.parse(result.content[0]?.text ?? '{}') as Record<string, unknown>
}

describe('hosted agent presence', () => {
  it('carries a person focus to graph_focus and agent calls to the activity feed', async () => {
    /** Tenant fixture. */
    const org = await Org.open()
    open.push(org)
    /** Member viewing the project. */
    const viewer = await org.member('presence-viewer@x.io', [
      { scope: { workspace: 'shop', project: 'site' }, access: 'read' }
    ])
    /** Project base path. */
    const base = `/t/${org.tenant}/w/shop/p/site`
    await org.project('other')
    /** Second project of the same workspace. */
    const other = `/t/${org.tenant}/w/shop/p/other`
    for (const target of [base, other]) {
      /** Pushed tree. */
      const pushed = await org.h.request(
        'PUT',
        `${target}/tree`,
        { base: 0, changes: FILES.map((file) => ({ path: file.path, content: file.content })) },
        { session: org.owner.session, origin: CONSOLE }
      )
      expect(pushed.status).toBe(200)
    }

    // A person points the agent at the hero node.
    /** Focus answer. */
    const set = await org.h.request(
      'POST',
      `${base}/agent/focus`,
      { address: 'node:home/hero-1', addresses: ['node:home/hero-1'] },
      { session: viewer.session, origin: CONSOLE }
    )
    expect(set.status).toBe(200)
    /** Focus the agent reads. */
    const focus = await callTool(org, base, viewer.session, 'graph_focus')
    expect((focus.focus as { readonly address: string }).address).toBe('node:home/hero-1')
    expect(Object.keys(focus.impacts as object)).toEqual(['node:home/hero-1'])
    /** Focus of the other project. */
    const otherFocus = await callTool(org, other, org.owner.session, 'graph_focus')
    expect(otherFocus.focus).toBeNull()

    // The agent reads the node; the feed reports it once, from the cursor on.
    /** Feed before the call. */
    const before = (
      await org.h.request('GET', `${base}/agent/activity`, undefined, { session: viewer.session })
    ).body as IActivity
    await callTool(org, base, viewer.session, 'graph_node', { address: 'node:home/hero-1' })
    /** Feed after the call. */
    const after = (
      await org.h.request('GET', `${base}/agent/activity?after=${before.cursor}`, undefined, {
        session: viewer.session
      })
    ).body as IActivity
    expect(after.items.map((item) => [item.tool, item.addresses])).toEqual([
      ['graph_node', ['node:home/hero-1']]
    ])
    /** Feed read again from the new cursor. */
    const again = (
      await org.h.request('GET', `${base}/agent/activity?after=${after.cursor}`, undefined, {
        session: viewer.session
      })
    ).body as IActivity
    expect(again.items).toEqual([])
    /** Feed of the other project. */
    const otherFeed = (
      await org.h.request('GET', `${other}/agent/activity`, undefined, {
        session: org.owner.session
      })
    ).body as IActivity
    expect(otherFeed.items).toEqual([])
  })
})
