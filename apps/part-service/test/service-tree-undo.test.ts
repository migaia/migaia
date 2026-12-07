/**
 * People see who changed a hosted project and can take back an agent's change. `GET …/tree/changes`
 * lists the latest revisions newest first with their author kind (human or agent) and whether undo
 * still applies; `POST …/tree/undo` commits a new revision restoring what one revision changed. An
 * undo is refused once a later revision touched the same files, and a read-only member cannot
 * undo.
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

/** One listed change. */
type IChange = {
  readonly rev: number
  readonly authorKind: string
  readonly changed: readonly string[]
  readonly undoable: boolean
  readonly undoOf?: number
}

/** Hero title as the tree at `base` holds it. */
async function heroTitle(org: Org, base: string): Promise<unknown> {
  /** Tree listing. */
  const tree = await org.h.request('GET', `${base}/tree`, undefined, {
    session: org.owner.session
  })
  /** Page entry. */
  const entry = (
    tree.body.files as readonly { readonly path: string; readonly hash: string }[]
  ).find((file) => file.path === 'pages/home.json')
  /** Page bytes. */
  const blob = await org.h.request('GET', `${base}/tree/blobs/${entry?.hash}`, undefined, {
    session: org.owner.session
  })
  /** Parsed page. */
  const page = JSON.parse(blob.text) as { readonly root: { readonly props: { title: unknown } } }
  return page.root.props.title
}

/** Changes listed for `base`. */
async function changes(org: Org, base: string, session: string): Promise<readonly IChange[]> {
  /** Answer. */
  const answer = await org.h.request('GET', `${base}/tree/changes`, undefined, { session })
  expect(answer.status).toBe(200)
  return (answer.body as { readonly items: readonly IChange[] }).items
}

describe('hosted change list and undo', () => {
  it('lists who changed what and takes back an agent change', async () => {
    /** Tenant fixture. */
    const org = await Org.open()
    open.push(org)
    /** Project base path. */
    const base = `/t/${org.tenant}/w/shop/p/site`
    /** Pushed tree. */
    const pushed = await org.h.request(
      'PUT',
      `${base}/tree`,
      { base: 0, changes: FILES.map((file) => ({ path: file.path, content: file.content })) },
      { session: org.owner.session, origin: CONSOLE }
    )
    expect(pushed.status).toBe(200)
    /** Agent allowed to write. */
    const agent = await org.agent([{ scope: { workspace: 'shop' }, access: 'write' }])
    /** Agent edit through the hosted MCP. */
    const edit = await org.h.request(
      'POST',
      `${base}/mcp`,
      {
        jsonrpc: '2.0',
        id: 'edit',
        method: 'tools/call',
        params: {
          name: 'edit_node',
          arguments: {
            address: 'node:home/hero-1',
            command: 'set-prop',
            payload: { name: 'title', value: 'Agent' }
          }
        }
      },
      { bearer: agent.token }
    )
    expect(edit.status).toBe(200)
    expect(await heroTitle(org, base)).toBe('Agent')

    /** Changes before the undo. */
    const before = await changes(org, base, org.owner.session)
    expect(before.map((c) => [c.rev, c.authorKind, c.undoable])).toEqual([
      [2, 'agent', true],
      // The agent revision touched the page after it, so the first push cannot be undone.
      [1, 'human', false]
    ])
    expect(before[0]?.changed).toEqual(['pages/home.json'])

    // A read-only member cannot undo.
    /** Read-only member. */
    const viewer = await org.member('undo-viewer@x.io', [
      { scope: { workspace: 'shop', project: 'site' }, access: 'read' }
    ])
    /** Refused undo. */
    const refused = await org.h.request(
      'POST',
      `${base}/tree/undo`,
      { rev: 2 },
      { session: viewer.session, origin: CONSOLE }
    )
    expect(refused.status).toBe(403)

    /** Owner's undo of the agent change. */
    const undone = await org.h.request(
      'POST',
      `${base}/tree/undo`,
      { rev: 2 },
      { session: org.owner.session, origin: CONSOLE }
    )
    expect(undone.status).toBe(200)
    expect((undone.body as { readonly rev: number }).rev).toBe(3)
    expect(await heroTitle(org, base)).toBe('Hi')

    /** Changes after the undo. */
    const after = await changes(org, base, org.owner.session)
    expect(after.map((c) => [c.rev, c.authorKind, c.undoable, c.undoOf])).toEqual([
      [3, 'human', true, 2],
      [2, 'agent', false, undefined],
      [1, 'human', false, undefined]
    ])

    // A later revision touched the same file: the agent change cannot be undone again.
    /** Second undo. */
    const again = await org.h.request(
      'POST',
      `${base}/tree/undo`,
      { rev: 2 },
      { session: org.owner.session, origin: CONSOLE }
    )
    expect(again.status).toBe(409)
    expect(await heroTitle(org, base)).toBe('Hi')
  })
})
