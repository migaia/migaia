/**
 * Browser tests for `DownloadFeature` payload conversion (Blob, bytes, string, JSON), URL downloads
 * through an injected HTTP Feature, abort races, progress-callback isolation, and input
 * validation.
 */
import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  CoreErrorCode,
  onRuntimeError,
  type IHttpFeature,
  type IHttpRequestOptions,
  type IHttpResponse
} from '@migaia/part-runtime'
import { DownloadFeature, type IDownloadProgress } from '../src/index.ts'

/** Anchor downloads captured by the stubbed `HTMLAnchorElement.click`. */
const clicked: { readonly download: string; readonly href: string }[] = []

afterEach(() => {
  vi.restoreAllMocks()
  clicked.length = 0
})

/** Replaces anchor clicks with a recorder so tests never start real browser downloads. */
function captureAnchorClicks(): void {
  vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (
    this: HTMLAnchorElement
  ) {
    clicked.push({ download: this.download, href: this.href })
  })
}

/** Fake HTTP Feature returning a fixed payload and replaying scripted progress events. */
class FakeHttp implements IHttpFeature {
  /** Transport name reported to callers. */
  readonly name = 'fake'
  /** Declares progress support so the download path wires `onProgress`. */
  readonly supportsProgress = true
  /** Payload returned as `response.data`. */
  readonly #payload: unknown
  /** Progress events replayed through `options.onProgress` before resolving. */
  readonly #events: readonly Parameters<NonNullable<IHttpRequestOptions['onProgress']>>[0][]
  /** Last request URL and options seen by `request`. */
  last: { url: string; options?: IHttpRequestOptions } | undefined

  /** Creates the fake with its payload and scripted progress events. */
  constructor(
    payload: unknown,
    events: readonly Parameters<NonNullable<IHttpRequestOptions['onProgress']>>[0][]
  ) {
    this.#payload = payload
    this.#events = events
  }

  /** Records the call, replays progress, and resolves with the payload. */
  async request<T = unknown>(
    url: string,
    options?: IHttpRequestOptions
  ): Promise<IHttpResponse<T>> {
    this.last = { url, options }
    for (const event of this.#events) options?.onProgress?.(event)
    return { ok: true, status: 200, statusText: 'OK', data: this.#payload as T }
  }
}

describe('DownloadFeature payload sources', () => {
  it('converts typed-array views, ArrayBuffers, strings and JSON values into sized blobs', async () => {
    captureAnchorClicks()
    /** Downloader under test. */
    const downloader = new DownloadFeature()
    /** Backing buffer whose middle slice is downloaded through a view. */
    const buffer = new Uint8Array([9, 1, 2, 3, 9]).buffer
    /** Result of downloading a 3-byte view into the buffer. */
    const viewResult = await downloader.start({
      filename: 'view.bin',
      data: new Uint8Array(buffer, 1, 3)
    })
    expect(viewResult).toEqual({ filename: 'view.bin', bytes: 3, ok: true })
    expect(downloader.getLastDownload()).toMatchObject({
      filename: 'view.bin',
      bytes: 3,
      mimeType: 'application/octet-stream',
      source: 'data'
    })

    await downloader.start({ filename: 'raw.bin', data: new ArrayBuffer(4), mimeType: 'x/raw' })
    expect(downloader.getLastDownload()).toMatchObject({ bytes: 4, mimeType: 'x/raw' })

    await downloader.start({ filename: 'note.txt', data: 'hello' })
    expect(downloader.getLastDownload()).toMatchObject({
      bytes: 5,
      mimeType: 'text/plain;charset=utf-8'
    })

    await downloader.start({ filename: 'obj.json', data: { a: 1 } })
    expect(downloader.getLastDownload()).toMatchObject({
      bytes: '{"a":1}'.length,
      mimeType: 'application/json;charset=utf-8'
    })

    await downloader.start({ filename: 'null.json', data: null })
    expect(downloader.getLastDownload()?.bytes).toBe('""'.length)
    expect(clicked.map((entry) => entry.download)).toEqual([
      'view.bin',
      'raw.bin',
      'note.txt',
      'obj.json',
      'null.json'
    ])
    expect(clicked.at(-1)?.href).toMatch(/^blob:/)
  })

  it('keeps a Blob as is or retypes it when mimeType differs, and records the source', async () => {
    captureAnchorClicks()
    /** Downloader under test. */
    const downloader = new DownloadFeature()
    /** Source blob typed as plain text. */
    const blob = new Blob(['abc'], { type: 'text/plain' })
    await downloader.start({ filename: 'a.txt', blob })
    expect(downloader.getLastDownload()).toMatchObject({ source: 'blob', mimeType: 'text/plain' })
    await downloader.start({ filename: 'a.csv', blob, mimeType: 'text/csv' })
    expect(downloader.getLastDownload()).toMatchObject({ source: 'blob', mimeType: 'text/csv' })
    expect(
      (window as unknown as { __partomLastDownload?: { filename: string } }).__partomLastDownload
        ?.filename
    ).toBe('a.csv')

    downloader.resetLastDownload()
    expect(downloader.getLastDownload()).toBeUndefined()
    expect(
      (window as unknown as { __partomLastDownload?: unknown }).__partomLastDownload
    ).toBeUndefined()
  })

  it('downloads a URL through the injected HTTP Feature with bounded progress percentages', async () => {
    captureAnchorClicks()
    /** Fake transport replaying unknown-total, partial, and complete progress. */
    const http = new FakeHttp(new Uint8Array([1, 2, 3, 4]).buffer, [
      { upload: { loaded: 1 } },
      { download: { loaded: 1 } },
      { download: { loaded: 2, total: 4 } },
      { download: { loaded: 4, total: 4 } }
    ])
    /** Progress snapshots reported to the caller. */
    const progress: IDownloadProgress[] = []
    /** Result of the URL download. */
    const result = await new DownloadFeature().start({
      filename: 'remote.bin',
      url: '/files/remote.bin',
      headers: { 'x-token': 't' },
      http,
      onProgress: (p) => progress.push(p)
    })
    expect(result.bytes).toBe(4)
    expect(http.last?.url).toBe('/files/remote.bin')
    expect(http.last?.options).toMatchObject({
      method: 'GET',
      responseType: 'bytes',
      headers: { 'x-token': 't' }
    })
    expect(progress).toEqual([
      { loaded: 1, total: undefined, percent: undefined },
      { loaded: 2, total: 4, percent: 50 },
      { loaded: 4, total: 4, percent: 100 }
    ])
  })

  it('reports a final 100% tick when the source never reported completion', async () => {
    captureAnchorClicks()
    /** Progress snapshots reported to the caller. */
    const progress: IDownloadProgress[] = []
    await new DownloadFeature().start({
      filename: 'quiet.txt',
      resource: async (ctx) => {
        ctx?.onProgress?.({ loaded: 1, total: 0 })
        return 'abcd'
      },
      onProgress: (p) => progress.push(p)
    })
    expect(progress).toEqual([
      { loaded: 1, total: 0, percent: undefined },
      { loaded: 4, total: 4, percent: 100 }
    ])
  })
})

describe('DownloadFeature failures', () => {
  it('rejects a blank filename and a request without any payload source', async () => {
    /** Downloader under test. */
    const downloader = new DownloadFeature()
    await expect(downloader.start({ filename: '  ', data: 'x' })).rejects.toMatchObject({
      code: CoreErrorCode.DOWNLOAD_FAILED
    })
    await expect(downloader.start({ filename: 'empty.txt' })).rejects.toMatchObject({
      code: CoreErrorCode.DOWNLOAD_FAILED
    })
  })

  it('rejects with HTTP_ABORTED when the signal is aborted before start', async () => {
    /** Controller aborted before the download begins. */
    const controller = new AbortController()
    controller.abort('stop')
    await expect(
      new DownloadFeature().start({ filename: 'a.txt', data: 'x', signal: controller.signal })
    ).rejects.toMatchObject({ code: CoreErrorCode.HTTP_ABORTED, cause: 'stop' })
  })

  it('lets a resource rejection through and ignores a later abort', async () => {
    /** Controller aborted after the resource already failed. */
    const controller = new AbortController()
    /** Loader failure surfaced unchanged. */
    const failure = new Error('loader failed')
    await expect(
      new DownloadFeature().start({
        filename: 'a.txt',
        signal: controller.signal,
        resource: async () => {
          throw failure
        }
      })
    ).rejects.toBe(failure)
    controller.abort()
  })

  it('resolves a resource with a signal and ignores progress reported after abort', async () => {
    captureAnchorClicks()
    /** Controller kept alive through the resource load. */
    const controller = new AbortController()
    /** Progress snapshots reported to the caller. */
    const progress: IDownloadProgress[] = []
    /** Result of the resource download. */
    const result = await new DownloadFeature().start({
      filename: 'ok.txt',
      signal: controller.signal,
      resource: async (ctx) => {
        ctx?.onProgress?.({ loaded: 2, total: 2, percent: 100 })
        return 'ok'
      },
      onProgress: (p) => progress.push(p)
    })
    expect(result.bytes).toBe(2)
    expect(progress).toEqual([{ loaded: 2, total: 2, percent: 100 }])
    controller.abort()
  })

  it('reports a throwing progress callback without failing the download', async () => {
    captureAnchorClicks()
    /** Runtime errors observed through the runtime error channel. */
    const reported: unknown[] = []
    /** Unsubscribe handle for the runtime error listener. */
    const off = onRuntimeError((error) => reported.push(error))
    try {
      /** Result of the download whose progress callback throws. */
      const result = await new DownloadFeature().start({
        filename: 'p.txt',
        data: 'x',
        onProgress: () => {
          throw new Error('progress boom')
        }
      })
      expect(result.ok).toBe(true)
    } finally {
      off()
    }
    expect(reported).toHaveLength(1)
    expect(reported[0]).toMatchObject({ code: CoreErrorCode.HTTP_PROGRESS_CALLBACK_FAILED })
    expect((reported[0] as Error).cause).toMatchObject({ message: 'progress boom' })
  })

  it('skips the anchor when URL.createObjectURL is unavailable but still records the download', async () => {
    captureAnchorClicks()
    /** Native `URL.createObjectURL` descriptor restored after the test. */
    const original = Object.getOwnPropertyDescriptor(URL, 'createObjectURL')
    Object.defineProperty(URL, 'createObjectURL', { value: undefined, configurable: true })
    try {
      /** Downloader under test. */
      const downloader = new DownloadFeature()
      await downloader.start({ filename: 'nourl.txt', data: 'x' })
      expect(clicked).toEqual([])
      expect(downloader.getLastDownload()?.filename).toBe('nourl.txt')
    } finally {
      if (original !== undefined) Object.defineProperty(URL, 'createObjectURL', original)
    }
  })
})
