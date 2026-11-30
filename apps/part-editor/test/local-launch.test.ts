/**
 * Per-project Local vs Cloud mode launch test on `EditorServer`: launching with
 * `mode=local&devOrigin=http://127.0.0.1:...&folderPath=...` binds that session to the local dev
 * server metadata, exposes `mode: 'local'`, `localDevOrigin`, `folderPath`, and direct `previewUrl:
 * '<localDevOrigin>/'` in `/api/session`, never proxies `/__part/*` or `/__preview/*` server-side
 * to `localDevOrigin`, and rejects non-loopback `devOrigin` URLs with HTTP 400.
 */
import { afterEach, describe, expect, it } from 'vitest'
import { EditorServer } from '../src/server.ts'
import { CatalogHeader } from '../src/text.ts'

/** Active servers torn down after each test. */
const cleanups: (() => Promise<void> | void)[] = []

afterEach(async () => {
  while (cleanups.length > 0) {
    const fn = cleanups.pop()
    await fn?.()
  }
})

describe('Per-project Local vs Cloud mode launch (direct browser CORS, no server-side Local proxy)', () => {
  it('exposes direct localDevOrigin in /api/session, never proxies server-side, and rejects non-loopback origins', async () => {
    /** Counter verifying EditorServer never makes server-side proxy calls to `localDev`. */
    let serverSideProxyHits = 0
    /** Stub local `partom dev` server. */
    const localDev = Bun.serve({
      hostname: '127.0.0.1',
      port: 0,
      fetch(): Response {
        serverSideProxyHits += 1
        return new Response('<html><body>LOCAL_DEV_PREVIEW_OK</body></html>', {
          headers: { 'content-type': 'text/html; charset=utf-8' }
        })
      }
    })
    cleanups.push(() => localDev.stop(true))
    const localOrigin = `http://127.0.0.1:${localDev.port}`

    /** Stub catalog server validating tickets and `auth.me`. */
    const catalog = Bun.serve({
      hostname: '127.0.0.1',
      port: 0,
      fetch(req) {
        const url = new URL(req.url)
        if (url.pathname === '/cmd/editor.redeem') {
          return Response.json(
            { output: { tenant: 'acme', workspace: 'main', project: 'orders-admin' } },
            {
              headers: {
                [CatalogHeader.sessionSet]: 'sid-local-1',
                [CatalogHeader.sessionMaxAge]: '3600'
              }
            }
          )
        }
        if (url.pathname === '/cmd/auth.me') {
          return Response.json({
            output: {
              user: { id: 'u1', displayName: 'Dev' },
              editor: { tenant: 'acme', workspace: 'main', project: 'orders-admin' }
            }
          })
        }
        return Response.json({ output: { url: null } })
      }
    })
    cleanups.push(() => catalog.stop(true))

    const editor = new EditorServer({
      service: `http://127.0.0.1:${catalog.port}`,
      editorOrigin: 'http://127.0.0.1',
      appClient: 'test-secret'
    })
    const editorUrl = await editor.start(0)
    cleanups.push(() => editor.stop())
    const origin = new URL(editorUrl).origin

    // 1. Non-loopback devOrigin is rejected with 400.
    const badRes = await fetch(`${origin}/launch`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', origin: 'http://127.0.0.1' },
      body: JSON.stringify({
        ticket: 'tkt-1',
        mode: 'local',
        devOrigin: 'https://evil.example.com'
      })
    })
    expect(badRes.status).toBe(400)

    // 2. Valid loopback local launch binds session metadata (`localOrigin` + `folderPath`).
    const launchRes = await fetch(`${origin}/launch`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', origin: 'http://127.0.0.1' },
      body: JSON.stringify({
        ticket: 'tkt-1',
        mode: 'local',
        devOrigin: localOrigin,
        folderPath: '/repo/orders-admin'
      })
    })
    expect(launchRes.status).toBe(200)
    const cookie = (launchRes.headers.get('set-cookie') ?? '').split(';')[0] ?? ''
    expect(cookie).toContain('part_editor_sid=sid-local-1')

    // 3. `/api/session` returns direct `localDevOrigin` and `previewUrl: '<localDevOrigin>/'`.
    const sessionRes = await fetch(`${origin}/api/session`, { headers: { cookie } })
    expect(sessionRes.status).toBe(200)
    const sessionBody = (await sessionRes.json()) as Record<string, unknown>
    expect(sessionBody.mode).toBe('local')
    expect(sessionBody.localDevOrigin).toBe(localOrigin)
    expect(sessionBody.folderPath).toBe('/repo/orders-admin')
    expect(sessionBody.previewUrl).toBe(`${localOrigin}/`)

    // 4. `EditorServer` does NOT proxy `/__part/state` or `/__preview/` to `localOrigin`.
    await fetch(`${origin}/__part/state`, { headers: { cookie } })
    await fetch(`${origin}/__preview/`, { headers: { cookie } })
    expect(serverSideProxyHits).toBe(0)
  })
})
