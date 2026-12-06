/**
 * The service's own HTTP headers are the `TS-` series: the credential travels in
 * `TS-Authorization`, a failure repeats its code and an English fallback message in `TS-Error-Code`
 * and `TS-Error-Message`, and every answer names its request in `TS-Request-Id`. A browser on an
 * allowed origin may send and read exactly the listed headers, never `*`.
 */
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest'
import { Harness } from './identity/harness.ts'
import { removeData, startCatalog, type ICatalog } from './support.ts'

/** Browser origin allowed to call the running service. */
const ORIGIN = 'http://localhost:5176'
/** Running dev service that allows `ORIGIN`. */
let served: ICatalog
/** Open in-process services closed after each test. */
const open: Harness[] = []

beforeAll(async () => {
  served = await startCatalog(['--dev', '--no-seed-demo', '--allow-origin', ORIGIN])
}, 60_000)

afterAll(async () => {
  await served?.stop()
  if (served !== undefined) removeData(served)
})

afterEach(async () => {
  for (const h of open.splice(0)) await h.close()
})

/** Lower-cased names of a comma-separated header list, sorted. */
function names(list: string | null): string[] {
  return (list ?? '')
    .split(',')
    .map((name) => name.trim().toLowerCase())
    .filter((name) => name !== '')
    .sort()
}

describe('TS- headers', () => {
  it('accepts the credential in TS-Authorization and ignores Authorization', async () => {
    const h = await Harness.open({})
    open.push(h)
    const user = await h.signup('ts@example.com', 'TS User')
    const named = await h.call(
      'auth.me',
      {},
      { headers: { 'ts-authorization': `Session ${user.session}` } }
    )
    expect(named.status).toBe(200)
    const standard = await h.call(
      'auth.me',
      {},
      { headers: { authorization: `Session ${user.session}` } }
    )
    expect(standard.status).toBe(401)
    expect(standard.body.error?.code).toBe('AUTH_REQUIRED')
  })

  it('repeats the code and message of a failure in TS-Error-Code and TS-Error-Message', async () => {
    const h = await Harness.open({})
    open.push(h)
    /** Refusals from the three places that answer one: a command, a byte route, the router. */
    const refusals = [
      await h.call('auth.me', {}, {}),
      await h.request('GET', '/t/none/w/none/p/none/tree', undefined, {}),
      await h.request('GET', '/no/such/path', undefined, {})
    ]
    for (const refusal of refusals) {
      /** Error of the JSON body. */
      const error = refusal.body.error as { code: string; message: string }
      expect(refusal.status).toBeGreaterThanOrEqual(400)
      expect(refusal.headers.get('ts-error-code')).toBe(error.code)
      expect(decodeURIComponent(refusal.headers.get('ts-error-message') ?? '')).toBe(error.message)
    }
    const user = await h.signup('ok@example.com', 'Ok User')
    const fine = await h.call(
      'auth.me',
      {},
      { headers: { 'ts-authorization': `Session ${user.session}` } }
    )
    expect(fine.headers.get('ts-error-code')).toBeNull()
    expect(fine.headers.get('ts-error-message')).toBeNull()
  })

  it('keeps a fallback message with other than plain characters readable after decoding', async () => {
    const res = await fetch(`${served.url}/demo/admin/products/${encodeURIComponent('灯 50%')}`)
    expect(res.status).toBe(404)
    const body = (await res.json()) as { code: string; message: string }
    expect(res.headers.get('ts-error-code')).toBe(body.code)
    expect(body.message).toContain('灯 50%')
    expect(decodeURIComponent(res.headers.get('ts-error-message') ?? '')).toBe(body.message)
  })

  it('names every answer in TS-Request-Id and keeps a well-formed id the caller sent', async () => {
    const generated = await fetch(`${served.url}/no/such/path`)
    expect(generated.headers.get('ts-request-id')).toMatch(/^[A-Za-z0-9._-]{8,64}$/)
    const other = await fetch(`${served.url}/no/such/path`)
    expect(other.headers.get('ts-request-id')).not.toBe(generated.headers.get('ts-request-id'))
    const kept = await fetch(`${served.url}/demo/admin/carriers`, {
      headers: { 'ts-request-id': 'trace-01.a_b' }
    })
    expect(kept.headers.get('ts-request-id')).toBe('trace-01.a_b')
    const replaced = await fetch(`${served.url}/demo/admin/carriers`, {
      headers: { 'ts-request-id': 'bad id with spaces' }
    })
    expect(replaced.headers.get('ts-request-id')).toMatch(/^[A-Za-z0-9._-]{8,64}$/)
  })

  it('lists for an allowed origin exactly the headers a browser may send and read', async () => {
    const preflight = await fetch(`${served.url}/demo/admin/carriers`, {
      method: 'OPTIONS',
      headers: { origin: ORIGIN, 'access-control-request-method': 'GET' }
    })
    expect(preflight.status).toBe(204)
    expect(names(preflight.headers.get('access-control-allow-headers'))).toEqual([
      'content-type',
      'if-none-match',
      'last-event-id',
      'ts-app-client',
      'ts-asset-name',
      'ts-authorization',
      'ts-request-id'
    ])
    const answer = await fetch(`${served.url}/no/such/path`, { headers: { origin: ORIGIN } })
    expect(names(answer.headers.get('access-control-expose-headers'))).toEqual([
      'etag',
      'ts-error-code',
      'ts-error-message',
      'ts-request-id'
    ])
    expect(answer.headers.get('access-control-allow-origin')).toBe(ORIGIN)
  })

  it('lists nothing for an origin that is not allowed', async () => {
    const preflight = await fetch(`${served.url}/demo/admin/carriers`, {
      method: 'OPTIONS',
      headers: { origin: 'http://elsewhere.test', 'access-control-request-method': 'GET' }
    })
    expect(preflight.headers.get('access-control-allow-headers')).toBeNull()
    expect(preflight.headers.get('access-control-allow-origin')).toBeNull()
    const answer = await fetch(`${served.url}/no/such/path`, {
      headers: { origin: 'http://elsewhere.test' }
    })
    expect(answer.headers.get('access-control-expose-headers')).toBeNull()
  })
})
