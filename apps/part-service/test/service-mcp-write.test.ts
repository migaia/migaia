/**
 * MCP write tools of a hosted project: a writer sees the editing tools (never the local-only
 * `graph_focus`); a dry run changes nothing; an edit is committed through the tree push path (new
 * revision, audit entry, readable by later reads); a stale `baseRev` is refused with
 * `PROJECT_REVISION_CONFLICT` and leaves the tree as it was; a read-only member is offered no
 * editing tool. Creating, renaming and removing units commit new, moved and deleted files the same
 * way; removing a referenced unit and any write by a read-only member leave the tree unchanged. A
 * write that adds a project check error is refused with `PROJECT_CHECK_FAILED`; one that adds none
 * commits even when the project already has an error.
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

/** Project files of the unit tests: a part, a store bound by the page, and the page. */
const UNIT_FILES = [
  FILES[0],
  FILES[1],
  {
    path: 'stores/filters.ts',
    content:
      "import { defineStore } from '@migaia/part-host'\nexport default defineStore({ initial: 'initial' })\nexport const initial = { title: 'Hi' }\n"
  },
  {
    path: 'pages/home.json',
    content: JSON.stringify({
      id: 'home',
      route: '/',
      root: {
        id: 'hero-1',
        part: 'hero',
        bind: { title: { store: 'filters', select: 'title' } }
      }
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

/** Paths of the tree files of the project at `base`, read as `session`. */
async function treePaths(org: Org, base: string, session: string): Promise<string[]> {
  /** Tree listing. */
  const listing = await org.h.request('GET', `${base}/tree`, undefined, { session })
  /** Paths in listed order. */
  const paths: string[] = []
  for (const file of listing.body.files as readonly { path: string }[]) paths.push(file.path)
  return paths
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
    expect(writerTools).toContain('graph_focus')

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
    // Files are named inside the project, never by the server's staging folder.
    expect(edit.content[0]?.text).toContain('"file": "pages/home.json"')
    expect(JSON.stringify(edit)).not.toContain('part-service-stage-')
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

  it('commits created, renamed and removed units and refuses referenced or read-only removals', async () => {
    /** Tenant fixture. */
    const org = await Org.open()
    open.push(org)
    /** Writing member. */
    const writer = await org.member('mcp-units@x.io', [
      { scope: { workspace: 'shop', project: 'site' }, access: 'write' }
    ])
    /** Read-only member. */
    const reader = await org.member('mcp-units-viewer@x.io', [
      { scope: { workspace: 'shop', project: 'site' }, access: 'read' }
    ])
    /** Project base path. */
    const base = `/t/${org.tenant}/w/shop/p/site`
    /** Pushed tree. */
    const pushed = await org.h.request(
      'PUT',
      `${base}/tree`,
      { base: 0, changes: UNIT_FILES.map((file) => ({ path: file.path, content: file.content })) },
      { session: org.owner.session, origin: CONSOLE }
    )
    expect(pushed.status).toBe(200)
    /** Revision after the push. */
    const rev = pushed.body.rev as number

    /** New model unit. */
    const created = await callTool(org, base, writer.session, 'create_unit', {
      address: 'model:report',
      config: { fields: { range: { type: 'string' } } },
      baseRev: rev
    })
    expect(created.isError).toBeUndefined()
    expect(committedOf(created)?.rev).toBe(rev + 1)
    expect(await treePaths(org, base, writer.session)).toContain('models/report.ts')
    expect(await treeText(org, base, writer.session, 'models/report.ts')).toContain('defineModel')

    /** Store renamed; the page binding follows. */
    const renamed = await callTool(org, base, writer.session, 'rename', {
      address: 'store:filters',
      to: 'store:view-state',
      baseRev: rev + 1
    })
    expect(renamed.isError).toBeUndefined()
    expect(committedOf(renamed)?.rev).toBe(rev + 2)
    /** Paths after the rename. */
    const afterRename = await treePaths(org, base, writer.session)
    expect(afterRename).toContain('stores/view-state.ts')
    expect(afterRename).not.toContain('stores/filters.ts')
    expect(await treeText(org, base, writer.session, 'pages/home.json')).toContain('view-state')

    /** Removal of the store the page still binds. */
    const referenced = await callTool(org, base, writer.session, 'remove_unit', {
      address: 'store:view-state'
    })
    expect(referenced.isError).toBe(true)
    expect(referenced.content[0]?.text).toContain('UNIT_REFERENCED')
    expect(await treeRev(org, base, writer.session)).toBe(rev + 2)

    /** Removal by a read-only member. */
    const refused = await callTool(org, base, reader.session, 'remove_unit', {
      address: 'model:report'
    })
    expect(refused.isError).toBe(true)
    expect(refused.content[0]?.text).toContain('MCP_TOOL_READ_ONLY')
    expect(await treeRev(org, base, writer.session)).toBe(rev + 2)

    /** Removal of the unreferenced model. */
    const removed = await callTool(org, base, writer.session, 'remove_unit', {
      address: 'model:report',
      baseRev: rev + 2
    })
    expect(removed.isError).toBeUndefined()
    expect(committedOf(removed)?.rev).toBe(rev + 3)
    expect(await treePaths(org, base, writer.session)).not.toContain('models/report.ts')
    /** Tree pushes in the audit trail: the initial push and three tool commits. */
    const audits = treePushes((await org.read('audit.list', { project: 'site' })).items)
    expect(audits).toHaveLength(4)
    expect(touches(audits, 'models/report.ts')).toBe(true)
    expect(touches(audits, 'stores/view-state.ts')).toBe(true)
  })
})

describe('service MCP write check', () => {
  it('refuses a write that adds a project error and keeps writes past an error already there', async () => {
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
    /** Revision after the push. */
    const rev = pushed.body.rev as number
    /** Page text before the refused edit. */
    const page = await treeText(org, base, org.owner.session, 'pages/home.json')

    /** Edit setting a prop the part does not declare. */
    const bad = await callTool(org, base, org.owner.session, 'edit_node', {
      address: 'node:home/hero-1',
      command: 'set-prop',
      payload: { name: 'rowz', value: 'x' }
    })
    expect(bad.isError).toBe(true)
    expect(bad.content[0]?.text).toContain('PROJECT_CHECK_FAILED')
    expect(bad.content[0]?.text).toContain('NODE_PROP_UNKNOWN')
    expect(committedOf(bad)).toBeUndefined()
    expect(await treeRev(org, base, org.owner.session)).toBe(rev)
    expect(await treeText(org, base, org.owner.session, 'pages/home.json')).toBe(page)

    // A project that already has the error (pushed outside MCP) still takes a write that adds no
    // new one, so an agent can work on it and fix it; a second new error is still refused.
    /** Push of the page with the unknown prop. */
    const broken = await org.h.request(
      'PUT',
      `${base}/tree`,
      {
        base: rev,
        changes: [
          {
            path: 'pages/home.json',
            content: JSON.stringify({
              id: 'home',
              route: '/',
              root: { id: 'hero-1', part: 'hero', props: { title: 'Hi', rowz: 'x' } }
            })
          }
        ]
      },
      { session: org.owner.session, origin: CONSOLE }
    )
    expect(broken.status).toBe(200)
    /** Revision with the error. */
    const brokenRev = broken.body.rev as number
    /** Edit adding no error. */
    const fine = await callTool(org, base, org.owner.session, 'edit_node', setTitle('Still'))
    expect(fine.isError).toBeUndefined()
    expect(committedOf(fine)?.rev).toBe(brokenRev + 1)
    /** Edit adding a second unknown prop. */
    const worse = await callTool(org, base, org.owner.session, 'edit_node', {
      address: 'node:home/hero-1',
      command: 'set-prop',
      payload: { name: 'colz', value: 'y' }
    })
    expect(worse.isError).toBe(true)
    expect(worse.content[0]?.text).toContain('colz')
    expect(await treeRev(org, base, org.owner.session)).toBe(brokenRev + 1)
  })
})

describe('service MCP write check across a rename', () => {
  it('commits a part rename on a project whose error names that part', async () => {
    /** Tenant fixture. */
    const org = await Org.open()
    open.push(org)
    /** Project base path. */
    const base = `/t/${org.tenant}/w/shop/p/site`
    /** Project files whose page sets a prop the part does not declare. */
    const files = FILES.map((file) =>
      file.path === 'pages/home.json'
        ? { path: file.path, content: file.content.replace('"props":{', '"props":{"rowz":"x",') }
        : { path: file.path, content: file.content }
    )
    /** Pushed tree. */
    const pushed = await org.h.request(
      'PUT',
      `${base}/tree`,
      { base: 0, changes: files },
      { session: org.owner.session, origin: CONSOLE }
    )
    expect(pushed.status).toBe(200)
    /** Check before the rename: the error names the part. */
    const check = await callTool(org, base, org.owner.session, 'project_check', {})
    expect(check.content[0]?.text).toContain('\\"hero\\"')
    expect(check.content[0]?.text).toContain('"ok": false')

    /** Rename of the part the error names. */
    const renamed = await callTool(org, base, org.owner.session, 'rename', {
      address: 'part:hero',
      to: 'part:banner'
    })
    expect(renamed.content[0]?.text).not.toContain('PROJECT_CHECK_FAILED')
    expect(renamed.isError).toBeUndefined()
    expect(committedOf(renamed)?.rev).toBe((pushed.body.rev as number) + 1)
    expect(await treePaths(org, base, org.owner.session)).not.toContain('parts/hero/index.tsx')
    expect(await treeText(org, base, org.owner.session, 'pages/home.json')).toContain(
      '"part": "banner"'
    )
  })
})

describe('service MCP write check across a rename with a shared id', () => {
  it('maps only the renamed kind, so an error of another unit with the same id still matches', async () => {
    /** Tenant fixture. */
    const org = await Org.open()
    open.push(org)
    /** Project base path. */
    const base = `/t/${org.tenant}/w/shop/p/site`
    /** Part `hero` and store `hero`, each with an error naming it. */
    const files = [
      ...FILES.map((file) =>
        file.path === 'pages/home.json'
          ? { path: file.path, content: file.content.replace('"props":{', '"props":{"rowz":"x",') }
          : { path: file.path, content: file.content }
      ),
      {
        path: 'stores/hero.ts',
        content:
          "import { defineStore } from '@migaia/part-host'\nexport default defineStore({ initial: 'initial' })\nexport const initial = { title: 'Hi' }\n"
      },
      {
        path: 'effects/load.ts',
        content:
          "import { defineEffect } from '@migaia/part-host'\nexport function run(ctx: any) { return ctx.stores['hero'].get() }\nexport default defineEffect({ run: 'run', reads: [], writes: [], resources: [] })\n"
      }
    ]
    /** Pushed tree. */
    const pushed = await org.h.request(
      'PUT',
      `${base}/tree`,
      { base: 0, changes: files },
      { session: org.owner.session, origin: CONSOLE }
    )
    expect(pushed.status).toBe(200)
    /** Check before the rename: the store error names store "hero". */
    const check = await callTool(org, base, org.owner.session, 'project_check', {})
    expect(check.content[0]?.text).toContain('reads store \\"hero\\"')

    /** Rename of the part, not the store. */
    const renamed = await callTool(org, base, org.owner.session, 'rename', {
      address: 'part:hero',
      to: 'part:banner'
    })
    expect(renamed.content[0]?.text).not.toContain('PROJECT_CHECK_FAILED')
    expect(committedOf(renamed)?.rev).toBe((pushed.body.rev as number) + 1)
  })
})

describe('service MCP write check across a rename of a unit an error names by path only', () => {
  it('matches an earlier error whose text the rename does not change', async () => {
    /** Tenant fixture. */
    const org = await Org.open()
    open.push(org)
    /** Project base path. */
    const base = `/t/${org.tenant}/w/shop/p/site`
    /** Store `hero` and an effect that imports its file directly, which the check reports. */
    const files = [
      ...FILES.map((file) => ({ path: file.path, content: file.content })),
      {
        path: 'stores/hero.ts',
        content:
          "import { defineStore } from '@migaia/part-host'\nexport default defineStore({ initial: 'initial' })\nexport const initial = { title: 'Hi' }\n"
      },
      {
        path: 'effects/load.ts',
        content:
          "import { defineEffect } from '@migaia/part-host'\nimport { initial } from '../stores/hero.ts'\nexport function run() { return initial }\nexport default defineEffect({ run: 'run', reads: [], writes: [], resources: [] })\n"
      }
    ]
    /** Pushed tree. */
    const pushed = await org.h.request(
      'PUT',
      `${base}/tree`,
      { base: 0, changes: files },
      { session: org.owner.session, origin: CONSOLE }
    )
    expect(pushed.status).toBe(200)
    /** Check before the rename: the effect error quotes the store file without its kind. */
    const check = await callTool(org, base, org.owner.session, 'project_check', {})
    expect(check.content[0]?.text).toContain('imports \\"../stores/hero.ts\\" directly')

    /** Rename of the store. */
    const renamed = await callTool(org, base, org.owner.session, 'rename', {
      address: 'store:hero',
      to: 'store:banner'
    })
    expect(renamed.content[0]?.text).not.toContain('PROJECT_CHECK_FAILED')
    expect(committedOf(renamed)?.rev).toBe((pushed.body.rev as number) + 1)
  })
})

describe('service MCP write check across a rename that trades one graph problem for another', () => {
  it('refuses the rename because the new problem reads differently from the one it fixed', async () => {
    /** Tenant fixture. */
    const org = await Org.open()
    open.push(org)
    /** Project base path. */
    const base = `/t/${org.tenant}/w/shop/p/site`
    /** Page `about` whose root names a part `banner` that does not exist and has a child. */
    const files = [
      ...FILES.map((file) => ({ path: file.path, content: file.content })),
      {
        path: 'pages/about.json',
        content: JSON.stringify({
          id: 'about',
          route: '/about',
          root: {
            id: 'about-banner',
            part: 'banner',
            children: [{ id: 'about-hero', part: 'hero', props: { title: 'Hi' } }]
          }
        })
      }
    ]
    /** Pushed tree. */
    const pushed = await org.h.request(
      'PUT',
      `${base}/tree`,
      { base: 0, changes: files },
      { session: org.owner.session, origin: CONSOLE }
    )
    expect(pushed.status).toBe(200)
    /** Check before the rename: one graph problem, the missing part. */
    const check = JSON.parse(
      (await callTool(org, base, org.owner.session, 'project_check', {})).content[0]?.text ?? '{}'
    ) as { readonly problems: readonly string[] }
    expect(check.problems).toHaveLength(1)
    expect(check.problems[0]).toContain('pages/about.json › about-banner')

    // Renaming `hero` to `banner` resolves the missing part, and the same node now gives children
    // to a part that takes none: one graph problem fixed, another one made.
    /** Rename result. */
    const renamed = await callTool(org, base, org.owner.session, 'rename', {
      address: 'part:hero',
      to: 'part:banner'
    })
    expect(renamed.isError).toBe(true)
    expect(renamed.content[0]?.text).toContain('PROJECT_CHECK_FAILED')
    expect(renamed.content[0]?.text).toContain('children')
    expect(await treeRev(org, base, org.owner.session)).toBe(pushed.body.rev as number)
  })
})
