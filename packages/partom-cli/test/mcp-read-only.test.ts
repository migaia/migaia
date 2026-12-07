/**
 * Read-only MCP serving: with `readOnly`, `tools/list` offers only the read tools and calling any
 * other tool returns a tool error coded `MCP_TOOL_READ_ONLY` without touching the project; the
 * default mode still offers the editing tools. With `local: false` the tools that only make sense
 * next to a local dev server are neither listed nor run (`MCP_TOOL_LOCAL_ONLY`).
 */
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { handleMcpJsonRpcRequest } from '../src/mcp.ts'

/** Temporary project roots removed after each test. */
const roots: string[] = []

afterEach(() => {
  for (const root of roots.splice(0)) rmSync(root, { recursive: true, force: true })
})

/** Home page of the fixture project. */
const PAGE = JSON.stringify({
  id: 'home',
  route: '/',
  root: { id: 'hero', part: 'hero', props: { title: 'Hi' } }
})

/** Project with one part and one page. */
function project(): string {
  /** Project root. */
  const root = mkdtempSync(join(tmpdir(), 'partom-mcp-ro-'))
  roots.push(root)
  /** Files by relative path. */
  const files: Record<string, string> = {
    'part.project.json': JSON.stringify({ org: 'acme', project: 'ro' }),
    'parts/hero/index.tsx': `import { definePart } from '@migaia/part-host'\nexport default definePart({ component: 'Hero', props: { title: 'string' }, events: [] })\nexport function Hero() { return null }\n`,
    'pages/home.json': PAGE
  }
  for (const [rel, text] of Object.entries(files)) {
    mkdirSync(dirname(join(root, rel)), { recursive: true })
    writeFileSync(join(root, rel), text)
  }
  return root
}

/** Tool names listed by `tools/list` in the given mode. */
async function listed(
  root: string,
  readOnly: boolean,
  local: boolean | undefined = undefined
): Promise<string[]> {
  /** Response. */
  const res = await handleMcpJsonRpcRequest(
    root,
    { jsonrpc: '2.0', id: 1, method: 'tools/list' },
    local === undefined ? { readOnly } : { readOnly, local }
  )
  if (res === undefined) throw new Error('tools/list returned no response')
  return (res.result as { readonly tools: readonly { readonly name: string }[] }).tools.map(
    (tool) => tool.name
  )
}

describe('read-only MCP serving', () => {
  it('lists only read tools when read-only, every tool otherwise', async () => {
    /** Project root. */
    const root = project()
    /** Read-only tool names. */
    const readOnly = await listed(root, true)
    for (const name of ['edit_node', 'create_unit', 'remove_unit', 'rename'])
      expect(readOnly).not.toContain(name)
    for (const name of [
      'graph_overview',
      'graph_find',
      'catalog_parts',
      'project_check',
      'graph_focus'
    ])
      expect(readOnly).toContain(name)
    expect(await listed(root, false)).toContain('edit_node')
  })

  it('refuses a write tool with MCP_TOOL_READ_ONLY and leaves the project unchanged', async () => {
    /** Project root. */
    const root = project()
    /** Response to the edit. */
    const res = await handleMcpJsonRpcRequest(
      root,
      {
        jsonrpc: '2.0',
        id: 2,
        method: 'tools/call',
        params: {
          name: 'edit_node',
          arguments: {
            address: 'node:home/hero',
            command: 'set-prop',
            payload: { name: 'title', value: 'Changed' }
          }
        }
      },
      { readOnly: true }
    )
    /** Tool result. */
    const result = res?.result as {
      readonly isError?: boolean
      readonly content: readonly { readonly text: string }[]
    }
    expect(result.isError).toBe(true)
    expect(result.content[0]?.text).toContain('MCP_TOOL_READ_ONLY')
    expect(readFileSync(join(root, 'pages/home.json'), 'utf8')).toBe(PAGE)
  })

  it('runs a read tool when read-only', async () => {
    /** Response to the overview. */
    const res = await handleMcpJsonRpcRequest(
      project(),
      { jsonrpc: '2.0', id: 3, method: 'tools/call', params: { name: 'graph_overview' } },
      { readOnly: true }
    )
    /** Tool result. */
    const result = res?.result as {
      readonly isError?: boolean
      readonly content: readonly { readonly text: string }[]
    }
    expect(result.isError).toBeUndefined()
    expect(result.content[0]?.text).toContain('home')
  })

  it('hides and refuses local-only tools when not serving next to a dev server', async () => {
    /** Project root. */
    const root = project()
    /** Tools of a remote writer. */
    const remote = await listed(root, false, false)
    expect(remote).toContain('edit_node')
    expect(remote).not.toContain('graph_focus')
    /** Response to the focus call. */
    const res = await handleMcpJsonRpcRequest(
      root,
      { jsonrpc: '2.0', id: 4, method: 'tools/call', params: { name: 'graph_focus' } },
      { local: false }
    )
    /** Tool result. */
    const result = res?.result as {
      readonly isError?: boolean
      readonly content: readonly { readonly text: string }[]
    }
    expect(result.isError).toBe(true)
    expect(result.content[0]?.text).toContain('MCP_TOOL_LOCAL_ONLY')
  })
})
