import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  CoreErrorCode,
  fetchHttp,
  onRuntimeError,
  ResourceRead,
  runResourceWrite,
  setHttpFeature,
  type ICodedError,
  type IHttpFeature,
  type IHttpProgress,
  type IHttpRequestOptions,
  type IHttpResponse,
  type IResourceOpContext,
  type ISnapshotProgress
} from '../src/index.ts'

afterEach(() => {
  setHttpFeature(fetchHttp)
  vi.restoreAllMocks()
})

/** Controllable progress-capable HTTP transport simulating chunked XHR uploads. */
class ProgressStubHttp implements IHttpFeature {
  /** Feature name. */
  readonly name = 'xhr-stub'
  /** Declares upload/download progress support. */
  readonly supportsProgress = true
  /** Deferred resolvers captured per active request. */
  activeOnProgress: ((event: { readonly upload?: IHttpProgress }) => void) | undefined
  /** Deferred signal captured from the active request. */
  activeSignal: AbortSignal | undefined
  /** Resolver settling the active request. */
  #resolveRequest: ((res: IHttpResponse<unknown>) => void) | undefined
  /** Rejecter failing the active request. */
  #rejectRequest: ((err: Error) => void) | undefined

  /** Starts a controlled HTTP request that waits until `finish` or `abort`. */
  request<T = unknown>(_url: string, options?: IHttpRequestOptions): Promise<IHttpResponse<T>> {
    this.activeOnProgress = options?.onProgress
    this.activeSignal = options?.signal
    /** Controllable promise settled via `finish`, `fail`, or `signal` abort. */
    const deferred = Promise.withResolvers<IHttpResponse<T>>()
    this.#resolveRequest = deferred.resolve as (res: IHttpResponse<unknown>) => void
    this.#rejectRequest = deferred.reject
    options?.signal?.addEventListener('abort', this.#handleAbort, { once: true })
    return deferred.promise
  }

  /** Rejects the active request when its AbortSignal fires. */
  #handleAbort = (): void => {
    this.#rejectRequest?.(new Error('aborted'))
  }

  /** Emits one upload progress chunk to the registered listener. */
  emitUpload(loaded: number, total: number): void {
    this.activeOnProgress?.({ upload: { loaded, total } })
  }

  /** Completes the active request with `data`. */
  finish(data: unknown): void {
    this.#resolveRequest?.({ ok: true, status: 200, statusText: 'OK', data })
  }

  /** Rejects the active request with `error`. */
  fail(error: Error): void {
    this.#rejectRequest?.(error)
  }
}

/** Throwing progress callback proving progress errors are isolated from request completion. */
function throwOnProgress(): void {
  throw new Error('progress listener crashed')
}

describe('HTTP progress reporting', () => {
  it('delivers monotonically increasing upload progress to snapshot subscribers and clears progress on completion', async () => {
    /** Progress-capable transport replacing default fetchHttp. */
    const transport = new ProgressStubHttp()
    setHttpFeature(transport)

    /** Resource read owning the snapshot observed by UI progress bars. */
    const read = new ResourceRead('uploads.list', async () => ['existing.png'])
    /** Recorded upload `loaded` values observed by snapshot subscribers. */
    const seenLoaded: number[] = []
    /** Unsubscribe handle. */
    const off = read.subscribe(() => {
      const upload = read.get().progress?.upload
      if (upload !== undefined) seenLoaded.push(upload.loaded)
    })

    try {
      /** Active upload write mirrored onto `read`'s snapshot. */
      const uploadPromise = runResourceWrite(
        [read],
        (async (file: { readonly name: string }, ctx: IResourceOpContext) => {
          const res = await ctx.http.request<{ readonly id: string }>('/api/upload', {
            method: 'POST',
            body: file.name
          })
          return res.data
        }) as (...args: never[]) => Promise<{ readonly id: string }>,
        { name: 'archive.bin' }
      )

      transport.emitUpload(256, 1024)
      transport.emitUpload(512, 1024)
      transport.emitUpload(1024, 1024)
      expect(read.get().progress).toEqual({ upload: { loaded: 1024, total: 1024 } })

      transport.finish({ id: 'file-1' })
      /** Resolved upload response. */
      const result = await uploadPromise
      expect(result).toEqual({ id: 'file-1' })
      expect(seenLoaded).toEqual([256, 512, 1024])
      // Progress field is completely removed once the request finishes.
      expect(read.get().progress).toBeUndefined()
      expect('progress' in read.get()).toBe(false)
    } finally {
      off()
    }
  })

  it('omits the progress field completely when using the default fetchHttp transport', async () => {
    setHttpFeature(fetchHttp)
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      new Response(JSON.stringify({ ok: true }), {
        status: 200,
        headers: { 'content-type': 'application/json' }
      })
    )

    /** Recorded non-undefined progress values observed during a fetch request. */
    const observedProgress: (ISnapshotProgress | undefined)[] = []
    /** Resource read executed over default fetchHttp. */
    const read = new ResourceRead('orders.list', async (ctx) => {
      const res = await ctx.http.request<{ readonly ok: boolean }>('/api/orders')
      return res.data
    })
    /** Unsubscribe handle. */
    const off = read.subscribe(() => {
      observedProgress.push(read.get().progress)
    })

    try {
      await read.refetch()
      expect(read.get().status).toBe('ready')
      expect(read.get().progress).toBeUndefined()
      expect('progress' in read.get()).toBe(false)
      expect(observedProgress.every((entry) => entry === undefined)).toBe(true)
    } finally {
      off()
    }
  })

  it('stops delivering progress updates and clears snapshot progress after abort', async () => {
    /** Progress-capable transport. */
    const transport = new ProgressStubHttp()
    setHttpFeature(transport)

    /** Resource read tracking upload progress. */
    const read = new ResourceRead('uploads.files', async () => [])
    /** Recorded upload byte counts. */
    const loadedEvents: number[] = []
    /** Unsubscribe handle. */
    const off = read.subscribe(() => {
      const upload = read.get().progress?.upload
      if (upload !== undefined) loadedEvents.push(upload.loaded)
    })

    try {
      /** External abort controller cancelling the upload mid-flight. */
      const ac = new AbortController()
      /** Upload write promise expected to reject on abort. */
      const uploadPromise = runResourceWrite(
        [read],
        (async (_args: { readonly signal: AbortSignal }, ctx: IResourceOpContext) => {
          return ctx.http.request('/api/upload', { method: 'POST' })
        }) as (...args: never[]) => Promise<IHttpResponse<unknown>>,
        { signal: ac.signal }
      )

      transport.emitUpload(100, 1000)
      expect(loadedEvents).toEqual([100])

      ac.abort()
      await expect(uploadPromise).rejects.toThrow('aborted')

      // Late progress ticks emitted after abort must be ignored.
      transport.emitUpload(600, 1000)
      expect(loadedEvents).toEqual([100])
      expect(read.get().progress).toBeUndefined()
    } finally {
      off()
    }
  })

  it('reports throwing progress callbacks via HTTP_PROGRESS_CALLBACK_FAILED without failing the request', async () => {
    /** Progress-capable transport. */
    const transport = new ProgressStubHttp()
    setHttpFeature(transport)

    /** Reported runtime errors captured while the upload runs. */
    const reported: ICodedError[] = []
    /** Error listener disposer. */
    const offErr = onRuntimeError((err) => reported.push(err as ICodedError))

    try {
      /** Resource read hosting the write request. */
      const read = new ResourceRead('uploads.docs', async () => [])
      /** Active upload write passing a throwing user `onProgress` callback. */
      const uploadPromise = runResourceWrite(
        [read],
        (async (_args: unknown, ctx: IResourceOpContext) => {
          const res = await ctx.http.request<{ readonly saved: boolean }>('/api/upload', {
            method: 'POST',
            onProgress: throwOnProgress
          })
          return res.data
        }) as (...args: never[]) => Promise<{ readonly saved: boolean }>,
        {}
      )

      transport.emitUpload(500, 1000)
      transport.finish({ saved: true })
      /** Completed request result despite the throwing progress callback. */
      const outcome = await uploadPromise
      expect(outcome).toEqual({ saved: true })
      expect(reported).toHaveLength(1)
      expect(reported[0].source).toBe('part.runtime')
      expect(reported[0].code).toBe(CoreErrorCode.HTTP_PROGRESS_CALLBACK_FAILED)
      expect((reported[0].cause as Error).message).toBe('progress listener crashed')
    } finally {
      offErr()
    }
  })
})
