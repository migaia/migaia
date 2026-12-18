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
    /** Focus as the console reads it, with the address an agent connects to. */
    const seen = await org.h.request('GET', `${base}/agent/focus`, undefined, {
      session: viewer.session
    })
    expect((seen.body.focus as { readonly address: string }).address).toBe('node:home/hero-1')
    expect(new URL(String(seen.body.endpoint)).pathname).toBe(`${base}/mcp`)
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

  it('gives the agent what the person views and what the preview reported', async () => {
    /** Tenant fixture. */
    const org = await Org.open()
    open.push(org)
    /** Member viewing the project. */
    const viewer = await org.member('presence-view@x.io', [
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

    // The editor reports the page and selection; the preview reports a failed request.
    /** View answer. */
    const viewed = await org.h.request(
      'POST',
      `${base}/agent/viewing`,
      { page: 'home', selected: ['node:home/hero-1', 7] },
      { session: viewer.session, origin: CONSOLE }
    )
    expect(viewed.status).toBe(200)
    /** Problem answer. */
    const reported = await org.h.request(
      'POST',
      `${base}/preview/problem`,
      { kind: 'chain', message: 'HTTP 500', code: 'REQUEST_FAILED', page: '/', ts: 5 },
      { session: viewer.session, origin: CONSOLE }
    )
    expect(reported.status).toBe(200)

    /** Focus the agent reads. */
    const focus = await callTool(org, base, viewer.session, 'graph_focus')
    expect(focus.viewing).toMatchObject({ page: 'home', selected: ['node:home/hero-1'] })
    /** Problems the agent reads. */
    const problems = await callTool(org, base, viewer.session, 'preview_problems', { after: 0 })
    expect(problems).toEqual({
      cursor: 1,
      items: [
        { seq: 1, kind: 'chain', message: 'HTTP 500', code: 'REQUEST_FAILED', page: '/', ts: 5 }
      ]
    })
    /** Problems read again from the cursor over HTTP. */
    const again = await org.h.request('GET', `${base}/preview/problems?after=1`, undefined, {
      session: viewer.session
    })
    expect(again.body).toEqual({ cursor: 1, items: [] })

    // Another project sees neither.
    /** Focus of the other project. */
    const otherFocus = await callTool(org, other, org.owner.session, 'graph_focus')
    expect(otherFocus.viewing).toBeNull()
    /** Problems of the other project. */
    const otherProblems = await callTool(org, other, org.owner.session, 'preview_problems')
    expect(otherProblems).toEqual({ cursor: 0, items: [] })
  })
})
