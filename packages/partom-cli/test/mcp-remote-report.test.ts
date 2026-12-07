/**
 * A server apart from any dev server (`local: false`, the hosted project endpoint) never sends
 * activity reports, even when the project files name a dev server URL in `.part/dev-server.json`; a
 * local server still reports there.
 */
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { createServer, type Server } from 'node:http'
import type { AddressInfo } from 'node:net'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { handleMcpJsonRpcRequest } from '../src/mcp.ts'

/** Temporary project roots removed after each test. */
const roots: string[] = []
/** Listening servers closed after each test. */
const servers: Server[] = []

afterEach(() => {
  for (const root of roots.splice(0)) rmSync(root, { recursive: true, force: true })
  for (const server of servers.splice(0)) server.close()
})

/** Request paths a listening server received, and its base URL. */
type ISink = { readonly url: string; readonly paths: string[] }

/** Starts a server on a free loopback port that records every request path. */
async function sink(): Promise<ISink> {
  /** Paths received. */
  const paths: string[] = []
  /** Recording server. */
  const server = createServer((req, res) => {
    paths.push(req.url ?? '')
    res.end('{}')
  })
  servers.push(server)
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve))
  return { url: `http://127.0.0.1:${(server.address() as AddressInfo).port}`, paths }
}

/** Project with one part and one page whose `.part/dev-server.json` names `url`. */
function project(url: string): string {
  /** Project root. */
  const root = mkdtempSync(join(tmpdir(), 'partom-mcp-remote-'))
  roots.push(root)
  /** Files by relative path. */
  const files: Record<string, string> = {
    'part.project.json': JSON.stringify({ org: 'acme', project: 'remote' }),
    '.part/dev-server.json': JSON.stringify({ url }),
    'parts/hero/index.tsx': `import { definePart } from '@migaia/part-host'\nexport default definePart({ component: 'Hero', props: { title: 'string' }, events: [] })\nexport function Hero() { return null }\n`,
    'pages/home.json': JSON.stringify({
      id: 'home',
      route: '/',
      root: { id: 'hero', part: 'hero', props: { title: 'Hi' } }
    })
  }
  for (const [rel, text] of Object.entries(files)) {
    mkdirSync(dirname(join(root, rel)), { recursive: true })
    writeFileSync(join(root, rel), text)
  }
  return root
}

/** Waits long enough for a fire-and-forget report to arrive. */
function settle(): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, 300))
}

describe('MCP activity reports', () => {
  it('sends none when serving apart from a dev server, and one when local', async () => {
    /** Recording server. */
    const target = await sink()
    /** Project naming it. */
    const root = project(target.url)
    /** Overview call. */
    const call = { jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: 'graph_overview' } }
    await handleMcpJsonRpcRequest(root, call, { local: false, readOnly: true })
    await settle()
    expect(target.paths).toEqual([])
    await handleMcpJsonRpcRequest(root, call)
    await settle()
    expect(target.paths.length).toBeGreaterThan(0)
  })
})
