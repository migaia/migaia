/**
 * The editor server copies a service answer to the browser. Service-only `TS-` headers (the session
 * token and its lifetime among them) must stay on the server; the failure and request id headers a
 * frontend reads must reach the browser.
 */
import { TsHeader } from '@migaia/part-contract'
import { afterEach, describe, expect, it } from 'vitest'
import { EditorServer } from '../src/server.ts'

/** Active servers torn down after each test. */
const cleanups: (() => Promise<void> | void)[] = []

afterEach(async () => {
  while (cleanups.length > 0) {
    /** Cleanup callback popped in LIFO order. */
    const stop = cleanups.pop()
    await stop?.()
  }
})

describe('EditorServer answer headers for the browser', () => {
  it('keeps session headers of the service on the server and passes failure headers on', async () => {
    /** Service stub: redeems a ticket, names the user, and refuses a build with the service headers. */
    const service = Bun.serve({
      hostname: '127.0.0.1',
      port: 0,
      fetch(request) {
        /** Requested path. */
        const path = new URL(request.url).pathname
        if (path === '/cmd/editor.redeem')
          return Response.json(
            { output: { tenant: 'acme', workspace: 'main', project: 'orders-admin' } },
            { headers: { [TsHeader.sessionSet]: 'sid-hidden-1', [TsHeader.sessionMaxAge]: '3600' } }
          )
        if (path === '/cmd/auth.me')
          return Response.json({
            output: {
              user: { id: 'u1', displayName: 'Lin Wei' },
              editor: { tenant: 'acme', workspace: 'main', project: 'orders-admin' }
            }
          })
        return Response.json(
          { error: { code: 'BUILD_BUSY', message: 'A build is running' } },
          {
            status: 409,
            headers: {
              [TsHeader.sessionSet]: 'sid-hidden-2',
              [TsHeader.sessionMaxAge]: '3600',
              [TsHeader.errorCode]: 'BUILD_BUSY',
              [TsHeader.errorMessage]: 'A%20build',
              [TsHeader.requestId]: 'request-0001'
            }
          }
        )
      }
    })
    cleanups.push(() => service.stop(true))
    /** Editor server on the stub. */
    const editor = new EditorServer({
      service: `http://127.0.0.1:${service.port}`,
      editorOrigin: 'http://127.0.0.1',
      appClient: 'test-secret'
    })
    /** Editor origin. */
    const origin = new URL(await editor.start(0)).origin
    cleanups.push(() => editor.stop())
    /** Launch answer carrying the session cookie. */
    const launch = await fetch(`${origin}/launch`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', origin: 'http://127.0.0.1' },
      body: JSON.stringify({ ticket: 'ticket-hidden-1' })
    })
    /** Session cookie pair. */
    const cookie = (launch.headers.get('set-cookie') ?? '').split(';')[0] ?? ''
    /** Refused publish as the browser receives it. */
    const answer = await fetch(`${origin}/api/publish`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', cookie, origin: 'http://127.0.0.1' },
      body: JSON.stringify({ env: 'staging' })
    })

    expect(answer.status).toBe(409)
    expect(launch.headers.get(TsHeader.sessionSet)).toBeNull()
    expect(answer.headers.get(TsHeader.sessionSet)).toBeNull()
    expect(answer.headers.get(TsHeader.sessionMaxAge)).toBeNull()
    expect(answer.headers.get(TsHeader.errorCode)).toBe('BUILD_BUSY')
    expect(answer.headers.get(TsHeader.errorMessage)).toBe('A%20build')
    expect(answer.headers.get(TsHeader.requestId)).toBe('request-0001')
  })
})
