/**
 * Integration test for two-way agent-map channel: MCP activity -> Vite HMR relay, focus ->
 * `graph_focus`, and error codes.
 */
import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { HostErrorCode } from '@migaia/part-host'
import { AGENT_MAP_HMR_EVENT, partCodegen } from '@migaia/part-host/vite'
import { reactTarget } from '@migaia/part-plugin-react'
import { executeMcpTool } from '../src/mcp-tools.ts'
import { generateProjectSkill } from '../src/skill-gen.ts'

/** Workspace root directory. */
const REPO_ROOT = resolve(import.meta.dirname, '../../..')
/** Root require for loading Vite without extra package dependencies. */
const rootRequire = createRequire(join(REPO_ROOT, 'package.json'))

/** Temporary directories removed after each test. */
const tempDirs: string[] = []

afterEach(() => {
  delete process.env.PART_DEV_SERVER_URL
  for (const dir of tempDirs.splice(0)) rmSync(dir, { recursive: true, force: true })
})

/** Writes a UTF-8 file inside `root`. */
function writeProjectFile(root: string, rel: string, content: string): void {
  const full = join(root, rel)
  mkdirSync(join(full, '..'), { recursive: true })
  writeFileSync(full, content, 'utf8')
}

/** Seeds a minimal project under `<projectsRoot>/demo/map-app`. */
function seedMapProject(projectsRoot: string): string {
  const projRoot = join(projectsRoot, 'demo', 'map-app')
  writeProjectFile(
    projRoot,
    'part.project.json',
    JSON.stringify({ org: 'demo', project: 'map-app' })
  )
  writeProjectFile(
    projRoot,
    'stores/orders.ts',
    `import { defineStore } from '@migaia/part-host'
export const initial = { status: 'open' }
export default defineStore({ initial: 'initial' })
`
  )
  writeProjectFile(
    projRoot,
    'parts/box.tsx',
    `import { definePart } from '@migaia/part-host'
export function Box() { return null }
export default definePart({ component: 'Box', props: { status: 'string' }, events: [] })
`
  )
  writeProjectFile(
    projRoot,
    'pages/orders.json',
    JSON.stringify({
      id: 'orders',
      route: '/orders',
      root: {
        id: 'orders-root',
        part: 'box',
        bind: { status: { store: 'orders', select: 'status' } }
      }
    })
  )
  return projRoot
}

describe('two-way agent-map channel (Vite HMR relay + graph_focus MCP tool)', () => {
  it('relays MCP activity via tianshu:agent-map, returns user focus via graph_focus, and enforces coded errors', async () => {
    const projectsRoot = mkdtempSync(join(tmpdir(), 'partom-agent-map-'))
    const outDir = mkdtempSync(join(tmpdir(), 'partom-agent-map-out-'))
    tempDirs.push(projectsRoot, outDir)
    const projRoot = seedMapProject(projectsRoot)

    // 1. Without a dev server: headless MCP tool calls succeed; graph_focus throws AGENT_DEV_SERVER_UNREACHABLE.
    const headlessOverview = await executeMcpTool(projRoot, 'graph_overview', {})
    expect(headlessOverview).toBeDefined()
    let unreachableErr: unknown
    try {
      await executeMcpTool(projRoot, 'graph_focus', {})
    } catch (err) {
      unreachableErr = err
    }
    expect((unreachableErr as { code?: string }).code).toBe(
      HostErrorCode.AGENT_DEV_SERVER_UNREACHABLE
    )

    // 2. Boot live Vite dev server with partCodegen.
    const vite = rootRequire('vite') as typeof import('vite')
    const server = await vite.createServer({
      root: projectsRoot,
      logLevel: 'silent',
      server: {
        host: '127.0.0.1',
        port: 0,
        strictPort: false,
        fs: { allow: [REPO_ROOT, projectsRoot, outDir] }
      },
      plugins: [
        ...(partCodegen({
          projectsRoot,
          outDir,
          target: reactTarget
        }) as unknown as import('vite').PluginOption[])
      ]
    })

    /** Captured Vite HMR custom events sent on `tianshu:agent-map`. */
    const hmrEvents: unknown[] = []
    const srvWithHot = server as unknown as {
      hot: { send: (event: string, data?: unknown) => void }
    }
    const origSend = srvWithHot.hot?.send
    srvWithHot.hot = {
      ...srvWithHot.hot,
      send(event: string, data?: unknown) {
        if (event === AGENT_MAP_HMR_EVENT) hmrEvents.push(data)
        if (typeof origSend === 'function') server.ws.send({ type: 'custom', event, data })
      }
    }

    try {
      await server.listen()
      const addr = server.httpServer?.address()
      const port = typeof addr === 'object' && addr !== null ? addr.port : 0
      expect(port).toBeGreaterThan(0)
      const baseUrl = `http://127.0.0.1:${port}`

      // Discovery file is automatically written in project root.
      expect(existsSync(join(projRoot, '.part/dev-server.json'))).toBe(true)

      // 3. MCP tool call fires activity -> Vite dev server relays `tianshu:agent-map`.
      await executeMcpTool(projRoot, 'graph_impact', { address: 'store:orders' })
      for (let attempt = 0; attempt < 40; attempt += 1) {
        if (
          hmrEvents.some(
            (e) =>
              (e as { channel?: string }).channel === 'activity' &&
              (e as { tool?: string }).tool === 'graph_impact' &&
              (e as { addresses?: string[] }).addresses?.includes('store:orders')
          )
        ) {
          break
        }
        await new Promise((r) => setTimeout(r, 25))
      }
      expect(
        hmrEvents.some(
          (e) =>
            (e as { channel?: string; tool?: string; addresses?: string[] }).channel ===
              'activity' &&
            (e as { tool?: string }).tool === 'graph_impact' &&
            (e as { addresses?: string[] }).addresses?.includes('store:orders')
        )
      ).toBe(true)

      // 4. Unknown focus address returns 404 + AGENT_FOCUS_UNKNOWN_ADDRESS.
      const badFocusRes = await fetch(`${baseUrl}/__part/agent/focus`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ address: 'store:does-not-exist' })
      })
      expect(badFocusRes.status).toBe(404)
      const badFocusJson = (await badFocusRes.json()) as { code?: string }
      expect(badFocusJson.code).toBe(HostErrorCode.AGENT_FOCUS_UNKNOWN_ADDRESS)

      // 5. Valid focus sets focus + broadcasts on HMR -> MCP `graph_focus` reads it back with impact.
      const goodFocusRes = await fetch(`${baseUrl}/__part/agent/focus`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ address: 'store:orders', note: 'inspect orders store' })
      })
      expect(goodFocusRes.status).toBe(200)
      expect(
        hmrEvents.some(
          (e) =>
            (e as { channel?: string; focus?: { address?: string } }).channel === 'focus' &&
            (e as { focus?: { address?: string } }).focus?.address === 'store:orders'
        )
      ).toBe(true)

      const focusTool = (await executeMcpTool(projRoot, 'graph_focus', {})) as {
        focus: { address: string; note?: string }
        impacts: Record<string, { directCount: number }>
      }
      expect(focusTool.focus.address).toBe('store:orders')
      expect(focusTool.focus.note).toBe('inspect orders store')
      expect(focusTool.impacts['store:orders'].directCount).toBeGreaterThan(0)

      // 6. Skill mentions `graph_focus` and stays compact (< 4 KB).
      const skill = await generateProjectSkill(projRoot)
      expect(skill).toContain('graph_focus')
      expect(skill.length).toBeLessThan(4000)
    } finally {
      await server.close()
    }
    // Discovery file is cleaned up on server close.
    expect(existsSync(join(projRoot, '.part/dev-server.json'))).toBe(false)
  }, 30_000)
})
