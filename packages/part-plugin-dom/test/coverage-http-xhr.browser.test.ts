/**
 * Browser tests for the `xhrHttp` Feature driven through a scripted `XMLHttpRequest` stand-in:
 * response decoding per `responseType`, HTTP/network/abort failures, and progress delivery.
 */
import { afterEach, describe, expect, it, vi } from 'vitest'
import { CoreErrorCode, type IHttpProgressEvent } from '@migaia/part-runtime'
import { xhrHttp } from '../src/index.ts'

/** Scripted `XMLHttpRequest` replacement whose events the test fires by hand. */
class FakeXhr extends EventTarget {
  /** Every instance created while the stub is installed, newest last. */
  static instances: FakeXhr[] = []
  /** Upload-side event target receiving upload progress listeners. */
  readonly upload = new EventTarget()
  /** Method and URL passed to `open`. */
  opened: { method: string; url: string } | undefined
  /** Headers passed to `setRequestHeader`. */
  readonly headers: Record<string, string> = {}
  /** Body passed to `send`, or `'not-sent'` before `send` runs. */
  sent: unknown = 'not-sent'
  /** Number of `abort()` calls. */
  aborts = 0
  /** Response decoding mode set by the runner. */
  responseType = ''
  /** HTTP status reported on load. */
  status = 0
  /** HTTP status text reported on load. */
  statusText = ''
  /** Text body reported on load. */
  responseText = ''
  /** Binary body reported on load. */
  response: unknown = null

  /** Registers the instance so the test can drive it. */
  constructor() {
    super()
    FakeXhr.instances.push(this)
  }

  /** Records the request line. */
  open(method: string, url: string): void {
    this.opened = { method, url }
  }

  /** Records one request header. */
  setRequestHeader(key: string, value: string): void {
    this.headers[key] = value
  }

  /** Records the body. */
  send(body: unknown): void {
    this.sent = body
  }

  /** Counts abort calls. */
  abort(): void {
    this.aborts += 1
  }

  /** Completes the request with the given status and body. */
  finish(status: number, statusText: string, text: string, response: unknown = null): void {
    this.status = status
    this.statusText = statusText
    this.responseText = text
    this.response = response
    this.dispatchEvent(new Event('load'))
  }
}

/** Builds a progress event with the given loaded/total values. */
function progressEvent(loaded: number, total: number | undefined): ProgressEvent {
  return new ProgressEvent('progress', {
    loaded,
    total: total ?? 0,
    lengthComputable: total !== undefined
  })
}

/** Returns the most recently created fake request. */
function lastXhr(): FakeXhr {
  /** Newest fake instance. */
  const xhr = FakeXhr.instances.at(-1)
  if (xhr === undefined) throw new Error('no XHR created')
  return xhr
}

afterEach(() => {
  vi.unstubAllGlobals()
  FakeXhr.instances = []
})

describe('xhrHttp response decoding', () => {
  it('parses JSON by default and sends method, headers and body', async () => {
    vi.stubGlobal('XMLHttpRequest', FakeXhr)
    /** Pending request under test. */
    const pending = xhrHttp.request('/api/items', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: '{"q":1}'
    })
    /** Fake request created by the call. */
    const xhr = lastXhr()
    expect(xhr.opened).toEqual({ method: 'POST', url: '/api/items' })
    expect(xhr.headers).toEqual({ 'content-type': 'application/json' })
    expect(xhr.sent).toBe('{"q":1}')
    xhr.finish(200, 'OK', '{"items":[1]}')
    await expect(pending).resolves.toEqual({
      ok: true,
      status: 200,
      statusText: 'OK',
      data: { items: [1] }
    })
  })

  it('returns undefined for an empty JSON body and the raw text for invalid JSON', async () => {
    vi.stubGlobal('XMLHttpRequest', FakeXhr)
    /** Request receiving an empty body. */
    const empty = xhrHttp.request('/empty')
    expect(lastXhr().sent).toBeNull()
    lastXhr().finish(204, 'No Content', '')
    expect((await empty).data).toBeUndefined()

    /** Request receiving non-JSON text. */
    const invalid = xhrHttp.request('/bad', { responseType: 'json' })
    lastXhr().finish(200, 'OK', 'not json')
    expect((await invalid).data).toBe('not json')
  })

  it('returns text for text mode and the ArrayBuffer for bytes mode', async () => {
    vi.stubGlobal('XMLHttpRequest', FakeXhr)
    /** Text-mode request. */
    const text = xhrHttp.request('/t', { responseType: 'text' })
    expect(lastXhr().responseType).toBe('')
    lastXhr().finish(200, 'OK', '{"raw":true}')
    expect((await text).data).toBe('{"raw":true}')

    /** Binary payload returned by the bytes request. */
    const buffer = new Uint8Array([1, 2]).buffer
    /** Bytes-mode request. */
    const bytes = xhrHttp.request('/b', { responseType: 'bytes' })
    expect(lastXhr().responseType).toBe('arraybuffer')
    lastXhr().finish(200, 'OK', '', buffer)
    expect((await bytes).data).toBe(buffer)
  })
})

describe('xhrHttp failures and progress', () => {
  it('rejects non-2xx statuses with HTTP_REQUEST_FAILED and ignores later events', async () => {
    vi.stubGlobal('XMLHttpRequest', FakeXhr)
    /** Request answered with 404. */
    const pending = xhrHttp.request('/missing')
    /** Fake request created by the call. */
    const xhr = lastXhr()
    xhr.finish(404, 'Not Found', '')
    xhr.dispatchEvent(new Event('error'))
    await expect(pending).rejects.toMatchObject({ code: CoreErrorCode.HTTP_REQUEST_FAILED })
  })

  it('rejects network errors with HTTP_NETWORK_ERROR', async () => {
    vi.stubGlobal('XMLHttpRequest', FakeXhr)
    /** Request failing at the network level. */
    const pending = xhrHttp.request('/down')
    lastXhr().dispatchEvent(new Event('error'))
    await expect(pending).rejects.toMatchObject({ code: CoreErrorCode.HTTP_NETWORK_ERROR })
  })

  it('rejects a native XHR abort with HTTP_ABORTED', async () => {
    vi.stubGlobal('XMLHttpRequest', FakeXhr)
    /** Request aborted by the XHR object itself. */
    const pending = xhrHttp.request('/x')
    lastXhr().dispatchEvent(new Event('abort'))
    await expect(pending).rejects.toMatchObject({ code: CoreErrorCode.HTTP_ABORTED })
  })

  it('never sends when the signal is already aborted and keeps the abort reason', async () => {
    vi.stubGlobal('XMLHttpRequest', FakeXhr)
    /** Controller aborted before the request. */
    const controller = new AbortController()
    controller.abort('cancelled')
    /** Request started with an aborted signal. */
    const pending = xhrHttp.request('/x', { signal: controller.signal })
    await expect(pending).rejects.toMatchObject({
      code: CoreErrorCode.HTTP_ABORTED,
      cause: 'cancelled'
    })
    expect(lastXhr().sent).toBe('not-sent')
    expect(lastXhr().aborts).toBe(1)
  })

  it('reports upload and download progress, then none after the signal aborts', async () => {
    vi.stubGlobal('XMLHttpRequest', FakeXhr)
    /** Controller aborted mid-flight. */
    const controller = new AbortController()
    /** Progress events delivered to the caller. */
    const events: IHttpProgressEvent[] = []
    /** Request with progress reporting. */
    const pending = xhrHttp.request('/up', {
      method: 'PUT',
      signal: controller.signal,
      onProgress: (event) => events.push(event)
    })
    /** Fake request created by the call. */
    const xhr = lastXhr()
    xhr.upload.dispatchEvent(progressEvent(5, 10))
    xhr.dispatchEvent(progressEvent(3, undefined))
    controller.abort()
    xhr.upload.dispatchEvent(progressEvent(10, 10))
    xhr.dispatchEvent(progressEvent(4, undefined))
    xhr.finish(200, 'OK', '{}')
    await expect(pending).rejects.toMatchObject({ code: CoreErrorCode.HTTP_ABORTED })
    expect(xhr.aborts).toBe(1)
    expect(events).toEqual([{ upload: { loaded: 5, total: 10 } }, { download: { loaded: 3 } }])
  })
})
