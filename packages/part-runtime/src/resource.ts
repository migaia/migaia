/**
 * Resource layer for generated apps:
 *
 * - `ResourceRead`: reactive async snapshot (fetch/XHR/custom op) with coalesced refetch & zero
 *   redundant renders
 * - `xhrRequest`: XMLHttpRequest helper with upload/download progress and AbortSignal
 * - `SubscriptionResource`: streaming WebSocket (`ws`) and Server-Sent Events (`sse`) reactive
 *   snapshots
 */
import { createPartRuntimeError, PartRuntimeErrorCode } from './error-code.ts'

/** Snapshot shape bound to data components. */
export type IResourceSnapshot<T = unknown> = {
  readonly status: 'loading' | 'ready' | 'error'
  readonly data?: T
  readonly error?: string
}

/** Reactive read handle backed by an async operation (`fetch`, `xhr`, or custom). */
export class ResourceRead<T> {
  /** Underlying async loader. */
  readonly #load: () => Promise<T>
  /** Registered subscriber callbacks. */
  readonly #listeners = new Set<() => void>()
  /** Current read snapshot. */
  #snapshot: IResourceSnapshot<T> = { status: 'loading' }
  /** Whether the initial load has started. */
  #started = false
  /** Monotonic generation counter to drop stale out-of-order responses. */
  #gen = 0

  /** Creates a read resource around an async function. */
  constructor(load: () => Promise<T>) {
    this.#load = load
  }

  /** Returns the current snapshot and triggers the initial fetch on first read. */
  get(): IResourceSnapshot<T> {
    if (!this.#started) void this.refetch()
    return this.#snapshot
  }

  /** Subscribes to snapshot changes and returns an unsubscribe function. */
  subscribe(listener: () => void): () => void {
    if (!this.#started) void this.refetch()
    this.#listeners.add(listener)
    return () => {
      this.#listeners.delete(listener)
    }
  }

  /**
   * Re-runs the loader, keeping existing `data` visible without spurious re-renders while
   * refreshing.
   */
  async refetch(): Promise<void> {
    this.#started = true
    /** Generation token for this request. */
    const token = ++this.#gen
    if (this.#snapshot.data === undefined && this.#snapshot.status !== 'loading') {
      this.#set({ status: 'loading' })
    }
    try {
      /** Loaded payload. */
      const data = await this.#load()
      if (token !== this.#gen) return
      this.#set({ status: 'ready', data })
    } catch (error) {
      if (token !== this.#gen) return
      this.#set({ status: 'error', data: this.#snapshot.data, error: String(error) })
    }
  }

  /** Updates the snapshot and notifies listeners. */
  #set(next: IResourceSnapshot<T>): void {
    this.#snapshot = next
    for (const listener of this.#listeners) listener()
  }
}

/** Progress payload emitted by `xhrRequest`. */
export type IXhrProgress = {
  readonly loaded: number
  readonly total: number
  readonly ratio: number
}

/** Options for `xhrRequest`. */
export type IXhrOptions = {
  readonly method?: string
  readonly headers?: Readonly<Record<string, string>>
  readonly body?: Document | XMLHttpRequestBodyInit | null
  readonly signal?: AbortSignal
  readonly onProgress?: (progress: IXhrProgress) => void
  readonly onUploadProgress?: (progress: IXhrProgress) => void
}

/** Sends an HTTP request via `XMLHttpRequest` with progress callbacks and `AbortSignal` support. */
export function xhrRequest<T = unknown>(url: string, options?: IXhrOptions): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    /** Underlying browser XHR instance. */
    const xhr = new XMLHttpRequest()
    xhr.open(options?.method ?? 'GET', url, true)
    for (const [k, v] of Object.entries(options?.headers ?? {})) xhr.setRequestHeader(k, v)

    /** Handles AbortSignal cancellation. */
    const onAbort = () => {
      xhr.abort()
      reject(createPartRuntimeError(PartRuntimeErrorCode.xhrAborted, `XHR aborted: ${url}`))
    }
    if (options?.signal) {
      if (options.signal.aborted) {
        onAbort()
        return
      }
      options.signal.addEventListener('abort', onAbort, { once: true })
    }

    if (options?.onProgress) {
      xhr.onprogress = (e) => {
        options.onProgress?.({
          loaded: e.loaded,
          total: e.total,
          ratio: e.lengthComputable && e.total > 0 ? e.loaded / e.total : 0
        })
      }
    }
    if (options?.onUploadProgress) {
      xhr.upload.onprogress = (e) => {
        options.onUploadProgress?.({
          loaded: e.loaded,
          total: e.total,
          ratio: e.lengthComputable && e.total > 0 ? e.loaded / e.total : 0
        })
      }
    }

    xhr.onload = () => {
      options?.signal?.removeEventListener('abort', onAbort)
      if (xhr.status >= 200 && xhr.status < 300) {
        /** Content-Type header for JSON detection. */
        const ct = xhr.getResponseHeader('content-type') ?? ''
        try {
          resolve((ct.includes('json') ? JSON.parse(xhr.responseText) : xhr.responseText) as T)
        } catch {
          resolve(xhr.responseText as T)
        }
      } else {
        reject(
          createPartRuntimeError(
            PartRuntimeErrorCode.xhrFailed,
            `XHR ${xhr.status} ${xhr.statusText}: ${url}`
          )
        )
      }
    }

    xhr.onerror = () => {
      options?.signal?.removeEventListener('abort', onAbort)
      reject(createPartRuntimeError(PartRuntimeErrorCode.xhrFailed, `XHR network error: ${url}`))
    }

    xhr.send(options?.body ?? null)
  })
}

/** Configuration for a streaming `ws` or `sse` subscription resource. */
export type ISubscriptionOptions<T> = {
  readonly kind: 'ws' | 'sse'
  readonly url: string
  readonly parse?: (raw: string) => T
}

/** Parses an incoming stream message as JSON, falling back to the raw string. */
function defaultStreamParse<T>(raw: string): T {
  try {
    return JSON.parse(raw) as T
  } catch {
    return raw as T
  }
}

/** Reactive WebSocket or EventSource (SSE) subscription resource with automatic connect/disconnect. */
export class SubscriptionResource<T = unknown> {
  /** Stream configuration. */
  readonly #options: ISubscriptionOptions<T>
  /** Registered subscriber callbacks. */
  readonly #listeners = new Set<() => void>()
  /** Current stream snapshot. */
  #snapshot: IResourceSnapshot<T> = { status: 'loading' }
  /** Active WebSocket or EventSource handle. */
  #handle: WebSocket | EventSource | undefined

  /** Creates a streaming subscription resource. */
  constructor(options: ISubscriptionOptions<T>) {
    this.#options = options
  }

  /** Returns the current snapshot. */
  get(): IResourceSnapshot<T> {
    return this.#snapshot
  }

  /**
   * Subscribes to stream updates; opens the underlying connection on first subscriber and closes on
   * last.
   */
  subscribe(listener: () => void): () => void {
    this.#listeners.add(listener)
    if (this.#handle === undefined) this.#connect()
    return () => {
      this.#listeners.delete(listener)
      if (this.#listeners.size === 0) this.close()
    }
  }

  /** Closes the underlying WebSocket/EventSource connection. */
  close(): void {
    this.#handle?.close()
    this.#handle = undefined
  }

  /** Opens the configured WebSocket or EventSource stream. */
  #connect(): void {
    /** Parser converting text frames to typed payloads. */
    const parse = this.#options.parse ?? defaultStreamParse<T>
    if (this.#options.kind === 'ws') {
      if (typeof WebSocket === 'undefined') return
      /** WebSocket connection. */
      const ws = new WebSocket(this.#options.url)
      this.#handle = ws
      ws.onmessage = (event) => {
        this.#set({ status: 'ready', data: parse(String(event.data)) })
      }
      ws.onerror = () => {
        this.#set({
          status: 'error',
          data: this.#snapshot.data,
          error: `WebSocket error: ${this.#options.url}`
        })
      }
    } else {
      if (typeof EventSource === 'undefined') return
      /** EventSource SSE connection. */
      const es = new EventSource(this.#options.url)
      this.#handle = es
      es.onmessage = (event) => {
        this.#set({ status: 'ready', data: parse(String(event.data)) })
      }
      es.onerror = () => {
        this.#set({
          status: 'error',
          data: this.#snapshot.data,
          error: `SSE error: ${this.#options.url}`
        })
      }
    }
  }

  /** Updates the snapshot and notifies subscribers. */
  #set(next: IResourceSnapshot<T>): void {
    this.#snapshot = next
    for (const listener of this.#listeners) listener()
  }
}
