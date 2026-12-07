/**
 * Read-only MCP endpoint of a hosted project (`POST /t/:tenant/w/:workspace/p/:project/mcp`): a
 * reader initializes, lists only read tools, runs a graph query against the pushed tree, and is
 * refused editing tools; a notification gets `202`, a body that is not JSON gets `-32700`, and the
 * route keeps the auth rules of the other project reads.
 */
import { afterEach, describe, expect, it } from 'vitest'
import { PartCatalogErrorCode } from '../src/error-code.ts'
import { CONSOLE } from './identity/harness.ts'
import { codeOf, Org } from './org.ts'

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

describe('service MCP endpoint', () => {
  it('serves read tools of the pushed tree to a reader and refuses edits', async () => {
    /** Tenant fixture. */
    const org = await Org.open()
    open.push(org)
    /** Read-only member. */
    const reader = await org.member('mcp-reader@x.io', [
      { scope: { workspace: 'shop', project: 'site' }, access: 'read' }
    ])
    /** Outsider. */
    const outsider = await org.h.signup('mcp-outsider@x.io', 'Outsider')
    /** Project base path. */
    const base = `/t/${org.tenant}/w/shop/p/site`
    /** Pushed tree. */
    const pushed = await org.h.request(
      'PUT',
      `${base}/tree`,
      {
        base: 0,
        changes: FILES.map((file) => ({
          path: file.path,
          bytesBase64: Buffer.from(file.content, 'utf8').toString('base64')
        }))
      },
      { session: org.owner.session, origin: CONSOLE }
    )
    expect(pushed.status).toBe(200)
    /** Sends one JSON-RPC message as the reader. */
    const rpc = (body: unknown) =>
      org.h.request('POST', `${base}/mcp`, body, { session: reader.session })

    /** Initialize answer. */
    const init = await rpc({ jsonrpc: '2.0', id: 1, method: 'initialize', params: {} })
    expect(init.status).toBe(200)
    expect(init.body.result).toMatchObject({ serverInfo: { name: 'partom-mcp' } })

    /** Listed tools. */
    const list = await rpc({ jsonrpc: '2.0', id: 2, method: 'tools/list' })
    /** Tool names. */
    const names = (list.body.result as { readonly tools: readonly { name: string }[] }).tools.map(
      (tool) => tool.name
    )
    expect(names).toContain('graph_overview')
    expect(names).not.toContain('edit_node')

    /** Graph overview of the pushed tree. */
    const overview = await rpc({
      jsonrpc: '2.0',
      id: 3,
      method: 'tools/call',
      params: { name: 'graph_overview' }
    })
    /** Its tool result. */
    const read = overview.body.result as IToolResult
    expect(read.isError).toBeUndefined()
    expect(read.content[0]?.text).toContain('home')

    /** Refused edit. */
    const edit = await rpc({
      jsonrpc: '2.0',
      id: 4,
      method: 'tools/call',
      params: { name: 'edit_node', arguments: { address: 'node:home/hero-1' } }
    })
    expect((edit.body.result as IToolResult).isError).toBe(true)
    expect((edit.body.result as IToolResult).content[0]?.text).toContain('MCP_TOOL_READ_ONLY')

    /** Notification. */
    const note = await rpc({ jsonrpc: '2.0', method: 'notifications/initialized' })
    expect(note.status).toBe(202)
    /** Another notification. */
    const cancelled = await rpc({
      jsonrpc: '2.0',
      method: 'notifications/cancelled',
      params: { requestId: 3 }
    })
    expect(cancelled.status).toBe(202)

    /** Body that is not JSON. */
    const bad = await org.h.request('POST', `${base}/mcp`, '{not json', {
      session: reader.session
    })
    expect(bad.status).toBe(200)
    expect(bad.body).toMatchObject({ jsonrpc: '2.0', id: null, error: { code: -32700 } })

    /** Anonymous call. */
    const anon = await org.h.request(
      'POST',
      `${base}/mcp`,
      { jsonrpc: '2.0', id: 5, method: 'ping' },
      { origin: null }
    )
    expect(anon.status).toBe(401)
    expect(codeOf(anon)).toBe(PartCatalogErrorCode.authRequired)
    /** Outsider call. */
    const hidden = await org.h.request(
      'POST',
      `${base}/mcp`,
      { jsonrpc: '2.0', id: 6, method: 'ping' },
      { session: outsider.session }
    )
    expect(hidden.status).toBe(404)
    expect(codeOf(hidden)).toBe(PartCatalogErrorCode.scopeNotFound)
  })
})
