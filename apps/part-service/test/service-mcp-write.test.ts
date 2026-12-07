/**
 * MCP write tools of a hosted project: a writer sees the editing tools (never the local-only
 * `graph_focus`); a dry run changes nothing; an edit is committed through the tree push path (new
 * revision, audit entry, readable by later reads); a stale `baseRev` is refused with
 * `PROJECT_REVISION_CONFLICT` and leaves the tree as it was; a read-only member is offered no
 * editing tool.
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

/** Tool call result as MCP returns it. */
type IToolResult = {
  readonly isError?: boolean
  readonly content: readonly { readonly text: string }[]
}

/** Audit entry fields the test reads. */
type IAuditItem = {
  readonly command?: string
  readonly targets: readonly { readonly module?: string }[]
}

/** Arguments of an `edit_node` call setting the hero title to `value`. */
function setTitle(value: string, extra: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    address: 'node:home/hero-1',
    command: 'set-prop',
    payload: { name: 'title', value },
    ...extra
  }
}

/** Committed part of a tool result: the JSON block holding `committed`, when present. */
function committedOf(result: IToolResult): { readonly rev: number } | undefined {
  for (const block of result.content)
    if (block.text.includes('"committed"'))
      return (JSON.parse(block.text) as { readonly committed: { readonly rev: number } }).committed
  return undefined
}

/** Audit entries of command `tree.push`. */
function treePushes(items: readonly IAuditItem[]): IAuditItem[] {
  /** Matching entries. */
  const out: IAuditItem[] = []
  for (const item of items) if (item.command === 'tree.push') out.push(item)
  return out
}

/** True when some entry of `items` targets file `path`. */
function touches(items: readonly IAuditItem[], path: string): boolean {
  for (const item of items)
    for (const target of item.targets) if (target.module === path) return true
  return false
}

/** Sends one JSON-RPC message to the MCP endpoint at `base` with `session`. */
function rpc(org: Org, base: string, session: string, body: unknown) {
  return org.h.request('POST', `${base}/mcp`, body, { session })
}

/** Result of tool `name` called with `args` as `session`. */
async function callTool(
  org: Org,
  base: string,
  session: string,
  name: string,
  args: Record<string, unknown>
): Promise<IToolResult> {
  /** Answer. */
  const answer = await rpc(org, base, session, {
    jsonrpc: '2.0',
    id: name,
    method: 'tools/call',
    params: { name, arguments: args }
  })
  return answer.body.result as IToolResult
}

/** Names of the tools offered to `session`. */
async function toolNames(org: Org, base: string, session: string): Promise<string[]> {
  /** Listed tools. */
  const answer = await rpc(org, base, session, { jsonrpc: '2.0', id: 'list', method: 'tools/list' })
  /** Names in listed order. */
  const names: string[] = []
  for (const tool of (
    answer.body.result as { readonly tools: readonly { readonly name: string }[] }
  ).tools)
    names.push(tool.name)
  return names
}

/** Text of tree file `path` of the project at `base`, read as `session`. */
async function treeText(org: Org, base: string, session: string, path: string): Promise<string> {
  /** Tree listing. */
  const listing = await org.h.request('GET', `${base}/tree`, undefined, { session })
  /** Hash of the file. */
  let hash = ''
  for (const file of listing.body.files as readonly { path: string; hash: string }[])
    if (file.path === path) hash = file.hash
  /** Blob answer. */
  const blob = await org.h.request('GET', `${base}/tree/blobs/${hash}`, undefined, { session })
  return blob.text
}

/** Current tree revision of the project at `base`, read as `session`. */
async function treeRev(org: Org, base: string, session: string): Promise<number> {
  return (await org.h.request('GET', `${base}/tree`, undefined, { session })).body.rev as number
}

describe('service MCP write tools', () => {
  it('commits edits through the tree push path with conflict checks and audit', async () => {
    /** Tenant fixture. */
    const org = await Org.open()
    open.push(org)
    /** Writing member. */
    const writer = await org.member('mcp-writer@x.io', [
      { scope: { workspace: 'shop', project: 'site' }, access: 'write' }
    ])
    /** Read-only member. */
    const reader = await org.member('mcp-viewer@x.io', [
      { scope: { workspace: 'shop', project: 'site' }, access: 'read' }
    ])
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
    /** Revision after the push. */
    const rev = pushed.body.rev as number
    /** Tools offered to the writer. */
    const writerTools = await toolNames(org, base, writer.session)
    expect(writerTools).toContain('edit_node')
    expect(writerTools).toContain('graph_overview')
    expect(writerTools).not.toContain('graph_focus')

    /** Dry run. */
    const dry = await callTool(
      org,
      base,
      writer.session,
      'edit_node',
      setTitle('Preview', { dryRun: true })
    )
    expect(dry.isError).toBeUndefined()
    expect(committedOf(dry)).toBeUndefined()
    expect(await treeRev(org, base, writer.session)).toBe(rev)

    /** Committed edit. */
    const edit = await callTool(
      org,
      base,
      writer.session,
      'edit_node',
      setTitle('Changed', { baseRev: rev })
    )
    expect(edit.isError).toBeUndefined()
    expect(committedOf(edit)?.rev).toBe(rev + 1)
    expect(await treeRev(org, base, writer.session)).toBe(rev + 1)
    expect(await treeText(org, base, writer.session, 'pages/home.json')).toContain('Changed')
    /** Tree pushes in the audit trail. */
    const audits = treePushes((await org.read('audit.list', { project: 'site' })).items)
    expect(audits).toHaveLength(2)
    expect(touches(audits, 'pages/home.json')).toBe(true)

    /** Edit against the revision before the commit. */
    const stale = await callTool(
      org,
      base,
      writer.session,
      'edit_node',
      setTitle('Late', { baseRev: rev })
    )
    expect(stale.isError).toBe(true)
    expect(stale.content[0]?.text).toContain('PROJECT_REVISION_CONFLICT')
    expect(await treeRev(org, base, writer.session)).toBe(rev + 1)

    /** Tools offered to the reader. */
    const readerTools = await toolNames(org, base, reader.session)
    expect(readerTools).not.toContain('edit_node')
  })
})
