import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  CoreErrorCode,
  Store,
  fetchHttp,
  getHttpFeature,
  httpRequest,
  reportError,
  setHttpFeature,
  type IHttpProgressEvent
} from '@migaia/part-runtime'
import { registerErrorSink } from '@migaia/part-runtime/shell'
import { DomErrorCode, ERROR_SOURCE, attachNativeErrorCapture, xhrHttp } from '../src/index.ts'

/** Saved native `XMLHttpRequest` constructor restored after XHR progress tests. */
const OriginalXhr = globalThis.XMLHttpRequest

/** Saved native `fetch` function restored after fetch transport tests. */
const originalFetch = globalThis.fetch

afterEach(() => {
  setHttpFeature(fetchHttp)
  globalThis.XMLHttpRequest = OriginalXhr
  globalThis.fetch = originalFetch
  vi.restoreAllMocks()
  window.localStorage.removeItem('test-dom-local-store')
  window.sessionStorage.removeItem('test-dom-session-store')
})

/** Fake `XMLHttpRequest` emitting deterministic upload/download progress and abort events. */
class FakeProgressXhr extends EventTarget {
  /** Active mock instance captured by the test harness. */
  static latest: FakeProgressXhr | undefined
  /** Upload event target supporting `addEventListener`/`removeEventListener`. */
  readonly upload = new EventTarget()
  /** HTTP status returned on load. */
  status = 200
  /** HTTP status text returned on load. */
  statusText = 'OK'
  /** Requested response type (`''` or `'arraybuffer'`). */
  responseType: XMLHttpRequestResponseType = ''
  /** Response body returned for text/json requests. */
  responseText = JSON.stringify({ saved: true })
  /** Response body returned for bytes requests. */
  response: unknown = null
  /** True after `abort()` is invoked by `xhrHttp`. */
  aborted = false
  /** Recorded request headers. */
  readonly headers = new Map<string, string>()

  /** Records request method and URL. */
  open(_method: string, _url: string): void {
    FakeProgressXhr.latest = this
  }

  /** Records a request header. */
  setRequestHeader(name: string, value: string): void {
    this.headers.set(name, value)
  }

  /** Accepts outgoing payload and awaits test-driven progress/load/abort events. */
  send(_body?: Document | XMLHttpRequestBodyInit | null): void {
    /* driven synchronously by test methods below */
  }

  /** Marks this request aborted and dispatches native `abort`. */
  abort(): void {
    this.aborted = true
    this.dispatchEvent(new Event('abort'))
  }

  /** Emits an upload progress tick. */
  emitUpload(loaded: number, total: number): void {
    this.upload.dispatchEvent(
      new ProgressEvent('progress', { lengthComputable: true, loaded, total })
    )
  }

  /** Emits a download progress tick. */
  emitDownload(loaded: number, total: number): void {
    this.dispatchEvent(new ProgressEvent('progress', { lengthComputable: true, loaded, total }))
  }

  /** Completes the request with HTTP 200. */
  emitLoad(): void {
    this.dispatchEvent(new Event('load'))
  }
}

describe('browser features: storage persistence, replaceable http (fetch/XHR), and native error capture', () => {
  it('persists and restores Store state via localStorage and sessionStorage independently', () => {
    /** Local-storage persisted store. */
    const localStore = new Store(
      { theme: 'light', count: 0 },
      { storage: 'local', key: 'test-dom-local-store', version: 1 }
    )
    localStore.set({ theme: 'dark', count: 7 })
    expect(window.localStorage.getItem('test-dom-local-store')).toContain('"dark"')
    expect(window.sessionStorage.getItem('test-dom-local-store')).toBeNull()

    /** Fresh store instance hydrating persisted state from `localStorage`. */
    const rehydratedLocal = new Store(
      { theme: 'light', count: 0 },
      { storage: 'local', key: 'test-dom-local-store', version: 1 }
    )
    expect(rehydratedLocal.get()).toEqual({ theme: 'dark', count: 7 })

    /** Session-storage persisted store. */
    const sessionStore = new Store(
      { draft: '' },
      { storage: 'session', key: 'test-dom-session-store', version: 1 }
    )
    sessionStore.set({ draft: 'order-note' })
    expect(window.sessionStorage.getItem('test-dom-session-store')).toContain('order-note')
    expect(window.localStorage.getItem('test-dom-session-store')).toBeNull()

    /** Fresh store instance hydrating persisted state from `sessionStorage`. */
    const rehydratedSession = new Store(
      { draft: '' },
      { storage: 'session', key: 'test-dom-session-store', version: 1 }
    )
    expect(rehydratedSession.get()).toEqual({ draft: 'order-note' })
  })

  it('sends requests via default fetchHttp, swaps to xhrHttp with upload/download progress, and stops progress on abort', async () => {
    /** Stubbed native fetch proving default transport uses `fetchHttp`. */
    const fetchSpy = vi.fn(
      async () => new Response(JSON.stringify({ via: 'fetch' }), { status: 200 })
    )
    globalThis.fetch = fetchSpy as unknown as typeof fetch

    expect(getHttpFeature().name).toBe('fetch')
    expect(getHttpFeature().supportsProgress).toBe(false)
    /** Progress events captured under fetch (must remain empty). */
    const fetchEvents: IHttpProgressEvent[] = []
    const fetchRes = await httpRequest<{ readonly via: string }>('/api/items', {
      method: 'POST',
      body: 'payload',
      onProgress: (ev) => fetchEvents.push(ev)
    })
    expect(fetchSpy).toHaveBeenCalledTimes(1)
    expect(fetchRes.data).toEqual({ via: 'fetch' })
    expect(fetchEvents).toHaveLength(0)

    /** Swap active `http` Feature to `xhrHttp` and run the same `httpRequest` API. */
    globalThis.XMLHttpRequest = FakeProgressXhr as unknown as typeof XMLHttpRequest
    setHttpFeature(xhrHttp)
    expect(getHttpFeature().name).toBe('xhr')
    expect(getHttpFeature().supportsProgress).toBe(true)

    /** Recorded upload and download progress ticks. */
    const xhrEvents: IHttpProgressEvent[] = []
    const xhrPromise = httpRequest<{ readonly saved: boolean }>('/api/items', {
      method: 'POST',
      body: 'payload',
      onProgress: (ev) => xhrEvents.push(ev)
    })

    const xhr = FakeProgressXhr.latest!
    xhr.emitUpload(50, 100)
    xhr.emitUpload(100, 100)
    xhr.emitDownload(25, 100)
    xhr.emitDownload(100, 100)
    xhr.emitLoad()

    const xhrRes = await xhrPromise
    expect(xhrRes.data).toEqual({ saved: true })
    expect(xhrEvents).toEqual([
      { upload: { loaded: 50, total: 100 } },
      { upload: { loaded: 100, total: 100 } },
      { download: { loaded: 25, total: 100 } },
      { download: { loaded: 100, total: 100 } }
    ])

    /** Aborting mid-flight rejects with `HTTP_ABORTED` and delivers zero further progress ticks. */
    const controller = new AbortController()
    const abortEvents: IHttpProgressEvent[] = []
    const abortedPromise = httpRequest('/api/items', {
      method: 'POST',
      body: 'payload',
      signal: controller.signal,
      onProgress: (ev) => abortEvents.push(ev)
    })

    const abortedXhr = FakeProgressXhr.latest!
    abortedXhr.emitUpload(20, 100)
    expect(abortEvents).toHaveLength(1)

    controller.abort('cancelled-by-user')
    let caughtAbort: unknown
    try {
      await abortedPromise
    } catch (error) {
      caughtAbort = error
    }
    expect((caughtAbort as { readonly code?: string })?.code).toBe(CoreErrorCode.HTTP_ABORTED)
    expect(abortedXhr.aborted).toBe(true)

    /** Late progress ticks arriving after abort must be silently ignored. */
    abortedXhr.emitUpload(80, 100)
    abortedXhr.emitDownload(40, 100)
    expect(abortEvents).toHaveLength(1)
  })

  it('captures native window errors and unhandled rejections to the shell error outlet exactly once', () => {
    /** Isolated event target avoiding Vitest uncaught-error runner interception on `window`. */
    const bus = new EventTarget()
    /** Errors received by the registered shell error outlet sink. */
    const received: unknown[] = []
    /** Detach handle for the shell error sink. */
    const offSink = registerErrorSink((error) => received.push(error))
    /** Detach handle for the native error capturer. */
    const disposeCapture = attachNativeErrorCapture({ target: bus, preventDefault: true })

    try {
      /** Distinct native Error dispatched twice must be delivered only once. */
      const boom = new Error('Native render crash')
      bus.dispatchEvent(new ErrorEvent('error', { error: boom, message: boom.message }))
      bus.dispatchEvent(new ErrorEvent('error', { error: boom, message: boom.message }))
      expect(received).toHaveLength(1)
      expect(received[0]).toBe(boom)

      /** Error already reported through runtime error reporting must not be reported again natively. */
      const alreadyReported = new Error('Handled in effect chain')
      reportError(alreadyReported)
      bus.dispatchEvent(
        new ErrorEvent('error', { error: alreadyReported, message: alreadyReported.message })
      )
      expect(received).toHaveLength(1)

      /**
       * Non-object unhandled rejection is wrapped with `DomErrorCode.NATIVE_ERROR` preserving
       * `cause`.
       */
      const rejectionEvent = new Event('unhandledrejection', { cancelable: true }) as Event & {
        reason?: unknown
      }
      rejectionEvent.reason = 'plain-string-rejection'
      bus.dispatchEvent(rejectionEvent)
      expect(received).toHaveLength(2)
      const wrapped = received[1] as Error & {
        readonly source?: string
        readonly code?: string
        readonly cause?: unknown
      }
      expect(wrapped.source).toBe(ERROR_SOURCE)
      expect(wrapped.code).toBe(DomErrorCode.NATIVE_ERROR)
      expect(wrapped.cause).toBe('plain-string-rejection')
    } finally {
      disposeCapture()
      offSink()
    }

    /** After disposal, subsequent native errors are no longer captured. */
    const afterDispose: unknown[] = []
    const offAfter = registerErrorSink((err) => afterDispose.push(err))
    try {
      bus.dispatchEvent(new ErrorEvent('error', { error: new Error('after-dispose') }))
      expect(afterDispose).toHaveLength(0)
    } finally {
      offAfter()
    }
  })
})
