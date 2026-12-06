import { afterEach, describe, expect, it } from 'vitest'
import { PartConsoleErrorCode } from '../src/error-code.ts'
import { CatalogRelay, isWhitelisted } from '../src/relay.ts'

/** Active loopback upstream servers closed after each test. */
const servers: { stop(closeActive?: boolean): void }[] = []

afterEach(() => {
  for (const server of servers.splice(0)) server.stop(true)
})

/** Console origin used across relay tests. */
const CONSOLE_ORIGIN = 'http://127.0.0.1:5176'

/** Starts a loopback HTTP server recording every forwarded request. */
function startUpstream(responder: (req: Request) => Response | Promise<Response>): {
  readonly url: string
  readonly seen: { method: string; path: string; headers: Headers; body: string }[]
} {
  /** Captured requests in arrival order. */
  const seen: { method: string; path: string; headers: Headers; body: string }[] = []
  /** Ephemeral Bun server on loopback. */
  const server = Bun.serve({
    hostname: '127.0.0.1',
    port: 0,
    async fetch(req) {
      /** Parsed URL for path + query capture. */
      const url = new URL(req.url)
      /** Raw body text. */
      const body = req.method === 'GET' || req.method === 'HEAD' ? '' : await req.text()
      seen.push({
        method: req.method,
        path: `${url.pathname}${url.search}`,
        headers: req.headers,
        body
      })
      return responder(req)
    }
  })
  servers.push(server)
  return { url: `http://127.0.0.1:${server.port}`, seen }
}

describe('CatalogRelay delivery & preset route whitelist and forwarding', () => {
  it('whitelists all delivery, tree, copy, build, env, and preset routes while blocking disallowed methods and unsafe segments', () => {
    /** Allowed `(method, rawPath)` pairs below `/api`. */
    const allowed: readonly [string, string][] = [
      ['GET', '/t/acme/w/core/p/orders/tree'],
      ['PUT', '/t/acme/w/core/p/orders/tree'],
      ['GET', '/t/acme/w/core/p/orders/tree/blobs/abc123'],
      ['POST', '/t/acme/w/core/p/orders/copy'],
      ['GET', '/t/acme/w/core/p/orders/builds'],
      ['POST', '/t/acme/w/core/p/orders/builds'],
      ['PUT', '/t/acme/w/core/p/orders/env/dev'],
      ['POST', '/t/acme/w/core/p/orders/env/dev/publish'],
      ['POST', '/t/acme/w/core/p/orders/env/prod/promote'],
      ['POST', '/t/acme/w/core/p/orders/env/prod/rollback'],
      ['GET', '/t/acme/presets'],
      ['POST', '/t/acme/presets'],
      ['POST', '/t/acme/cmd/preset.list'],
      ['POST', '/t/acme/cmd/preset.create'],
      ['POST', '/t/acme/w/core/cmd/delivery.listBuilds']
    ]
    for (const [method, path] of allowed) {
      expect(isWhitelisted(method, path), `${method} ${path}`).toBe(true)
    }

    /** Disallowed methods and unsafe/traversal paths must be rejected. */
    const denied: readonly [string, string][] = [
      ['DELETE', '/t/acme/w/core/p/orders/tree'],
      ['POST', '/t/acme/w/core/p/orders/tree'],
      ['PUT', '/t/acme/w/core/p/orders/tree/blobs/abc123'],
      ['GET', '/t/acme/w/core/p/orders/copy'],
      ['DELETE', '/t/acme/w/core/p/orders/builds'],
      ['GET', '/t/acme/w/core/p/orders/env/prod/promote'],
      ['GET', '/t/acme/w/core/p/orders/env/prod/rollback'],
      ['GET', '/t/acme/w/core/p/orders/env/dev/publish'],
      ['DELETE', '/t/acme/presets'],
      ['GET', '/t/acme/w/core/p/../orders/tree'],
      ['POST', '/t/acme%2Fother/w/core/p/orders/copy'],
      ['GET', '/t/acme/w/core/p//builds']
    ]
    for (const [method, path] of denied) {
      expect(isWhitelisted(method, path), `${method} ${path}`).toBe(false)
    }
  })

  it('enforces Origin check on delivery writes and forwards safe requests with session cookie translation', async () => {
    /** Recording upstream returning 200 JSON or 409 conflict on request. */
    const upstream = startUpstream((req) => {
      /** Target URL. */
      const url = new URL(req.url)
      if (url.pathname.endsWith('/tree') && req.method === 'PUT') {
        return new Response(
          JSON.stringify({
            error: {
              source: 'part.catalog',
              code: 'PROJECT_REVISION_CONFLICT',
              message: 'conflict'
            },
            currentRev: 2,
            conflicts: ['pages/home.json']
          }),
          { status: 409, headers: { 'content-type': 'application/json' } }
        )
      }
      return new Response(JSON.stringify({ ok: true, forwarded: url.pathname + url.search }), {
        status: 200,
        headers: { 'content-type': 'application/json' }
      })
    })
    /** Relay bound to the loopback upstream. */
    const relay = new CatalogRelay(upstream.url, 'console-app-secret')
    /** Client metadata. */
    const client = { address: '127.0.0.1' }

    // Write without matching Origin is rejected with 403 CONSOLE_ORIGIN_REJECTED before hitting upstream.
    const badOrigin = await relay.forward(
      new Request(`${CONSOLE_ORIGIN}/api/t/acme/w/core/p/orders/copy`, {
        method: 'POST',
        headers: { origin: 'http://evil.example', 'content-type': 'application/json' },
        body: JSON.stringify({ name: 'orders-copy', title: 'Orders Copy' })
      }),
      client,
      new AbortController().signal
    )
    expect(badOrigin.status).toBe(403)
    expect(((await badOrigin.json()) as { error: { code: string } }).error.code).toBe(
      PartConsoleErrorCode.originRejected
    )
    expect(upstream.seen).toHaveLength(0)

    // GET /tree?since=1 forwards query string and translates session cookie while stripping browser Authorization.
    const getTree = await relay.forward(
      new Request(`${CONSOLE_ORIGIN}/api/t/acme/w/core/p/orders/tree?since=1`, {
        method: 'GET',
        headers: {
          cookie: 'part_console_sid=sid-123; other=ignored',
          'ts-authorization': 'Bearer spoofed-token'
        }
      }),
      client,
      new AbortController().signal
    )
    expect(getTree.status).toBe(200)
    expect(upstream.seen[0]?.path).toBe('/t/acme/w/core/p/orders/tree?since=1')
    expect(upstream.seen[0]?.headers.get('ts-authorization')).toBe('Session sid-123')
    expect(upstream.seen[0]?.headers.get('ts-app-client')).toBe('console-app-secret')

    // PUT /tree with valid Origin forwards body and relays 409 PROJECT_REVISION_CONFLICT transparently.
    const conflict = await relay.forward(
      new Request(`${CONSOLE_ORIGIN}/api/t/acme/w/core/p/orders/tree`, {
        method: 'PUT',
        headers: {
          origin: CONSOLE_ORIGIN,
          'content-type': 'application/json',
          cookie: 'part_console_sid=sid-123'
        },
        body: JSON.stringify({ base: 1, changes: [] })
      }),
      client,
      new AbortController().signal
    )
    expect(conflict.status).toBe(409)
    expect(((await conflict.json()) as { currentRev: number }).currentRev).toBe(2)

    // POST /env/prod/promote and POST /presets forward cleanly with matching Origin.
    const promote = await relay.forward(
      new Request(`${CONSOLE_ORIGIN}/api/t/acme/w/core/p/orders/env/prod/promote`, {
        method: 'POST',
        headers: {
          origin: CONSOLE_ORIGIN,
          'content-type': 'application/json',
          cookie: 'part_console_sid=sid-123'
        },
        body: JSON.stringify({ from: 'dev' })
      }),
      client,
      new AbortController().signal
    )
    expect(promote.status).toBe(200)
    expect(upstream.seen.at(-1)?.path).toBe('/t/acme/w/core/p/orders/env/prod/promote')

    const preset = await relay.forward(
      new Request(`${CONSOLE_ORIGIN}/api/t/acme/presets`, {
        method: 'POST',
        headers: {
          origin: CONSOLE_ORIGIN,
          'content-type': 'application/json',
          cookie: 'part_console_sid=sid-123'
        },
        body: JSON.stringify({ id: 'nova', name: 'Nova' })
      }),
      client,
      new AbortController().signal
    )
    expect(preset.status).toBe(200)
    expect(upstream.seen.at(-1)?.path).toBe('/t/acme/presets')
  })
})
