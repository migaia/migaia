/**
 * The console relay and the `TS-` headers: the browser cannot set the credential or client headers,
 * its request id reaches the service, and of the service's `TS-` response headers only the failure
 * code, the fallback message and the request id reach the browser.
 */
import { TsHeader } from '@migaia/part-contract'
import { afterEach, describe, expect, it } from 'vitest'
import { CatalogRelay } from '../src/relay.ts'

/** Loopback service stubs closed after each test. */
const servers: { stop(closeActive?: boolean): void }[] = []

afterEach(() => {
  for (const server of servers.splice(0)) server.stop(true)
})

describe('CatalogRelay TS- headers', () => {
  it('replaces browser credential headers, forwards the request id and hides session headers', async () => {
    /** Headers of the forwarded request, as the service received them. */
    let received = new Headers()
    /** Service stub refusing the call with every kind of `TS-` response header. */
    const service = Bun.serve({
      hostname: '127.0.0.1',
      port: 0,
      fetch(request) {
        received = request.headers
        return Response.json(
          { error: { source: 'part.catalog', code: 'PRESET_UNKNOWN', message: 'No preset' } },
          {
            status: 404,
            headers: {
              [TsHeader.errorCode]: 'PRESET_UNKNOWN',
              [TsHeader.errorMessage]: 'No%20preset',
              [TsHeader.requestId]: 'trace-0001',
              [TsHeader.sessionMaxAge]: '3600',
              [TsHeader.sessionSet]: 'sid-secret'
            }
          }
        )
      }
    })
    servers.push(service)
    /** Relay on the stub. */
    const relay = new CatalogRelay(`http://127.0.0.1:${service.port}`, 'console-app-secret')
    /** Answer as the browser receives it. */
    const answer = await relay.forward(
      new Request('http://127.0.0.1:5176/api/t/acme/presets', {
        headers: {
          [TsHeader.requestId]: 'trace-0001',
          [TsHeader.authorization]: 'Session stolen',
          [TsHeader.appClient]: 'forged-client',
          [TsHeader.clientAddress]: '203.0.113.9'
        }
      }),
      { address: '127.0.0.1' },
      new AbortController().signal
    )

    expect(received.get(TsHeader.requestId)).toBe('trace-0001')
    expect(received.get(TsHeader.authorization)).toBe('AppClient console-app-secret')
    expect(received.get(TsHeader.appClient)).toBeNull()
    expect(received.get(TsHeader.clientAddress)).toBe('127.0.0.1')
    expect(answer.status).toBe(404)
    expect(answer.headers.get(TsHeader.errorCode)).toBe('PRESET_UNKNOWN')
    expect(answer.headers.get(TsHeader.errorMessage)).toBe('No%20preset')
    expect(answer.headers.get(TsHeader.requestId)).toBe('trace-0001')
    expect(answer.headers.get(TsHeader.sessionSet)).toBeNull()
    expect(answer.headers.get(TsHeader.sessionMaxAge)).toBeNull()
  })
})
