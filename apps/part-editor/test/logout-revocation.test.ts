/**
 * Regression test for Addendum 31 item 5: `POST /api/logout` on `EditorServer` must revoke the
 * editor session server-side via `auth.logout` (not merely clear the browser cookie), so reusing
 * the old session token/cookie is immediately refused.
 */
import { afterEach, describe, expect, it, vi } from 'vitest'
import { EditorServer, type IEditorServerErrorReport } from '../src/server.ts'
import { CatalogHeader, ServerText } from '../src/text.ts'

/** Active servers torn down after each test. */
const cleanups: (() => Promise<void> | void)[] = []

afterEach(async () => {
  while (cleanups.length > 0) {
    /** Cleanup callback popped in LIFO order. */
    const fn = cleanups.pop()
    await fn?.()
  }
})

describe('EditorServer /api/logout server-side session revocation', () => {
  it('revokes the editor session via auth.logout and rejects reuse of the old session token', async () => {
    /** Active server-side sessions mimicking `part-service` session storage. */
    const activeSessions = new Set<string>()
    /** Count of `auth.logout` calls received by the catalog. */
    let logoutCalls = 0
    /** Last HTTP status returned by catalog `auth.me` for the old session. */
    let lastMeStatus = 0

    /** Stateful catalog stub enforcing server-side session validity. */
    const catalog = Bun.serve({
      hostname: '127.0.0.1',
      port: 0,
      fetch(req) {
        const url = new URL(req.url)
        const authHeader = req.headers.get('ts-authorization') ?? ''
        const sessionToken = authHeader.startsWith(CatalogHeader.schemeSession)
          ? authHeader.slice(CatalogHeader.schemeSession.length)
          : ''
        if (url.pathname === '/cmd/editor.redeem') {
          activeSessions.add('sid-revoke-1')
          return Response.json(
            { output: { tenant: 'acme', workspace: 'main', project: 'orders-admin' } },
            {
              headers: {
                [CatalogHeader.sessionSet]: 'sid-revoke-1',
                [CatalogHeader.sessionMaxAge]: '3600'
              }
            }
          )
        }
        if (url.pathname === '/cmd/auth.me') {
          if (!activeSessions.has(sessionToken)) {
            lastMeStatus = 401
            return Response.json(
              { error: { code: 'UNAUTHORIZED', message: 'Session ended' } },
              { status: 401, headers: { [CatalogHeader.sessionClear]: '1' } }
            )
          }
          lastMeStatus = 200
          return Response.json({
            output: {
              user: { id: 'u1', displayName: 'Lin Wei' },
              editor: { tenant: 'acme', workspace: 'main', project: 'orders-admin' }
            }
          })
        }
        if (url.pathname === '/cmd/auth.logout') {
          logoutCalls += 1
          activeSessions.delete(sessionToken)
          return Response.json(
            { output: { ok: true } },
            { status: 200, headers: { [CatalogHeader.sessionClear]: '1' } }
          )
        }
        return Response.json({ output: { url: null } })
      }
    })
    cleanups.push(() => catalog.stop(true))

    /** Running `EditorServer` bound to the stateful catalog. */
    const editor = new EditorServer({
      service: `http://127.0.0.1:${catalog.port}`,
      editorOrigin: 'http://127.0.0.1',
      appClient: 'test-secret'
    })
    const editorUrl = await editor.start(0)
    cleanups.push(() => editor.stop())
    const origin = new URL(editorUrl).origin

    // 1. Launch and obtain an editor session cookie.
    const launchRes = await fetch(`${origin}/launch`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', origin: 'http://127.0.0.1' },
      body: JSON.stringify({ ticket: 'tkt-revoke-1' })
    })
    expect(launchRes.status).toBe(200)
    const oldCookie = (launchRes.headers.get('set-cookie') ?? '').split(';')[0] ?? ''
    expect(oldCookie).toContain('part_editor_sid=sid-revoke-1')

    // 2. Session works before logout.
    const beforeRes = await fetch(`${origin}/api/session`, { headers: { cookie: oldCookie } })
    expect(beforeRes.status).toBe(200)
    expect(lastMeStatus).toBe(200)

    // 3. Logout revokes the session server-side and clears the browser cookie.
    const logoutRes = await fetch(`${origin}/api/logout`, {
      method: 'POST',
      headers: { cookie: oldCookie, origin: 'http://127.0.0.1' }
    })
    expect(logoutRes.status).toBe(200)
    expect(logoutCalls).toBe(1)
    expect(activeSessions.has('sid-revoke-1')).toBe(false)
    expect(logoutRes.headers.get('set-cookie') ?? '').toContain('Max-Age=0')

    // 4. Reusing the old session cookie is refused (catalog returns 401; editor returns 404).
    const afterRes = await fetch(`${origin}/api/session`, { headers: { cookie: oldCookie } })
    expect(lastMeStatus).toBe(401)
    expect(afterRes.status).toBe(404)
    expect(afterRes.headers.get('set-cookie') ?? '').toContain('Max-Age=0')
  })

  it('returns 502 with canonical message and reports original error cause when catalog logout is unreachable', async () => {
    const reports: IEditorServerErrorReport[] = []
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
                [CatalogHeader.sessionSet]: 'sid-logout-502',
                [CatalogHeader.sessionMaxAge]: '3600'
              }
            }
          )
        }
        if (url.pathname === '/cmd/auth.me') {
          return Response.json({
            output: {
              user: { id: 'u1', displayName: 'Lin Wei' },
              editor: { tenant: 'acme', workspace: 'main', project: 'orders-admin' }
            }
          })
        }
        return Response.json({ output: {} })
      }
    })
    cleanups.push(() => catalog.stop(true))

    const editor = new EditorServer({
      service: `http://127.0.0.1:${catalog.port}`,
      editorOrigin: 'http://127.0.0.1',
      appClient: 'test-secret',
      onError: (report) => reports.push(report)
    })
    const editorUrl = await editor.start(0)
    cleanups.push(() => editor.stop())
    const origin = new URL(editorUrl).origin

    const launchRes = await fetch(`${origin}/launch`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', origin: 'http://127.0.0.1' },
      body: JSON.stringify({ ticket: 'tkt-502' })
    })
    expect(launchRes.status).toBe(200)
    const cookie = (launchRes.headers.get('set-cookie') ?? '').split(';')[0] ?? ''

    const injectedError = new TypeError('Catalog socket closed')
    const realFetch = globalThis.fetch
    const spy = vi.spyOn(globalThis, 'fetch').mockImplementation((input, init) => {
      const target =
        typeof input === 'string' ? input : input instanceof URL ? input.href : input.url
      if (target.endsWith('/cmd/auth.logout')) return Promise.reject(injectedError)
      return realFetch(input, init)
    })
    cleanups.push(() => spy.mockRestore())

    const logoutRes = await realFetch(`${origin}/api/logout`, {
      method: 'POST',
      headers: { cookie, origin: 'http://127.0.0.1' }
    })
    expect(logoutRes.status).toBe(502)
    expect(await logoutRes.json()).toEqual({ ok: false, error: ServerText.catalogLogoutFailed })
    const logoutReport = reports.find((r) => r.operation === 'logout')
    expect(logoutReport).toBeDefined()
    expect(logoutReport?.cause).toBe(injectedError)
  })
})
