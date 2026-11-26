/**
 * Browser file download Feature (`framework/browser/download.ts`): Supports downloading from a
 * `Blob`, raw string/CSV/byte data, a URL via the active `http` Feature (with `{ loaded, total,
 * percent }` progress reporting), or an async resource call. Triggers a browser `<a
 * download={filename}>` object URL download, revokes the object URL, and records
 * `window.__partomLastDownload` for headless verification.
 */
import {
  CoreErrorCode,
  coreErrorText,
  createCoreError,
  getHttpFeature,
  reportError,
  type IHttpFeature
} from '@migaia/part-runtime'
import { createDomError, DomErrorCode } from './error-code.ts'
import { domErrorText } from './text.ts'
import { hasUserActivation } from './windows.ts'

/** Normalized download progress reported by `DownloadFeature.start`. */
export type IDownloadProgress = {
  readonly loaded: number
  readonly total?: number
  readonly percent?: number
}

/** Context forwarded to resource download loaders for cancellation and incremental progress. */
export type IDownloadResourceContext = {
  readonly signal?: AbortSignal
  readonly onProgress?: (progress: IDownloadProgress) => void
}

/** Options accepted by `DownloadFeature.start`. */
export type IDownloadOptions = {
  readonly source?: 'blob' | 'url' | 'resource' | 'data'
  readonly blob?: Blob
  readonly data?: unknown
  readonly mimeType?: string
  readonly url?: string
  readonly headers?: Readonly<Record<string, string>>
  readonly resource?: (ctx?: IDownloadResourceContext) => Promise<unknown>
  readonly filename: string
  readonly http?: IHttpFeature
  readonly signal?: AbortSignal
  readonly onProgress?: (progress: IDownloadProgress) => void
  /** When true, requires active browser user activation before initiating the download. */
  readonly requireUserActivation?: boolean
  /** Explicit user-activation flag override for deferred/queued execution guards. */
  readonly userActivation?: boolean
}

/** Result returned by `DownloadFeature.start`. */
export type IDownloadResult = {
  readonly filename: string
  readonly bytes: number
  readonly ok: true
}

/** Headless verification record stored on `window.__partomLastDownload`. */
export type ILastDownloadRecord = {
  readonly filename: string
  readonly bytes: number
  readonly mimeType: string
  readonly source: string
  readonly timestamp: number
}

/** Computes a bounded integer percentage `[0..100]` when `total` is positive. */
function computePercent(loaded: number, total: number | undefined): number | undefined {
  if (total === undefined || total <= 0) return undefined
  return Math.min(100, Math.max(0, Math.round((loaded / total) * 100)))
}

/**
 * Invokes a download progress callback safely; callback errors are reported and never abort
 * downloads.
 */
function safeProgress(
  callback: ((progress: IDownloadProgress) => void) | undefined,
  progress: IDownloadProgress
): void {
  if (callback === undefined) return
  try {
    callback(progress)
  } catch (error) {
    reportError(
      createCoreError(
        CoreErrorCode.HTTP_PROGRESS_CALLBACK_FAILED,
        coreErrorText.httpProgressCallbackFailed(),
        error
      )
    )
  }
}

/** Converts an arbitrary download payload (`Blob`, bytes, string, or JSON value) into a `Blob`. */
function payloadToBlob(payload: unknown, mimeType: string | undefined): Blob {
  if (payload instanceof Blob) {
    if (mimeType && payload.type !== mimeType) return new Blob([payload], { type: mimeType })
    return payload
  }
  if (payload instanceof ArrayBuffer) {
    return new Blob([payload], { type: mimeType ?? 'application/octet-stream' })
  }
  if (ArrayBuffer.isView(payload)) {
    /**
     * Copy view bytes into a fresh Uint8Array backed by a standard ArrayBuffer for Blob
     * compatibility.
     */
    const bytes = new Uint8Array(payload.byteLength)
    bytes.set(new Uint8Array(payload.buffer, payload.byteOffset, payload.byteLength))
    return new Blob([bytes], { type: mimeType ?? 'application/octet-stream' })
  }
  if (typeof payload === 'string') {
    return new Blob([payload], { type: mimeType ?? 'text/plain;charset=utf-8' })
  }
  return new Blob([JSON.stringify(payload ?? '')], {
    type: mimeType ?? 'application/json;charset=utf-8'
  })
}

/**
 * Triggers a browser `<a download>` click using an object URL and revokes the URL immediately
 * after.
 */
function triggerAnchorDownload(blob: Blob, filename: string): void {
  if (
    typeof document === 'undefined' ||
    typeof URL === 'undefined' ||
    typeof URL.createObjectURL !== 'function'
  ) {
    return
  }
  /** Temporary object URL pointing at `blob`. */
  const objectUrl = URL.createObjectURL(blob)
  /** Synthetic anchor element clicked programmatically to initiate browser download. */
  const anchor = document.createElement('a')
  anchor.href = objectUrl
  anchor.download = filename
  anchor.style.display = 'none'
  try {
    document.body?.appendChild(anchor)
    anchor.click()
  } finally {
    anchor.remove()
    if (typeof URL.revokeObjectURL === 'function') URL.revokeObjectURL(objectUrl)
  }
}

/** Records the last completed download metadata on `window.__partomLastDownload` when in a browser. */
function recordBrowserDownload(record: ILastDownloadRecord): void {
  if (typeof window === 'undefined') return
  /** Window extension carrying last download metadata for headless E2E assertions. */
  const host = window as unknown as { __partomLastDownload?: ILastDownloadRecord }
  host.__partomLastDownload = record
}

/** Throws a coded `HTTP_ABORTED` error when `signal` is already aborted. */
function assertNotAborted(signal: AbortSignal | undefined, label: string): void {
  if (signal?.aborted) {
    throw createCoreError(
      CoreErrorCode.HTTP_ABORTED,
      coreErrorText.httpAborted(label),
      signal.reason
    )
  }
}

/**
 * Races an async `work` promise against `signal` abort so cancelled resource loaders never emit
 * files.
 */
function awaitWithAbort<T>(
  work: Promise<T>,
  signal: AbortSignal | undefined,
  label: string
): Promise<T> {
  if (signal === undefined) return work
  assertNotAborted(signal, label)
  return new Promise<T>((resolve, reject) => {
    /** Abort handler rejecting immediately when the signal fires mid-flight. */
    const runner = new AbortRaceGuard<T>(signal, label, resolve, reject)
    work.then(runner.onFulfilled, runner.onRejected)
  })
}

/** Stateful promise/abort race coordinator avoiding nested callbacks. */
class AbortRaceGuard<T> {
  /** Signal watched for cancellation. */
  readonly #signal: AbortSignal
  /** Resource or filename label for abort diagnostics. */
  readonly #label: string
  /** Outer promise resolve callback. */
  readonly #resolve: (value: T) => void
  /** Outer promise reject callback. */
  readonly #reject: (reason: unknown) => void
  /** Guards single settlement. */
  #settled = false

  /** Attaches the abort listener immediately. */
  constructor(
    signal: AbortSignal,
    label: string,
    resolve: (value: T) => void,
    reject: (reason: unknown) => void
  ) {
    this.#signal = signal
    this.#label = label
    this.#resolve = resolve
    this.#reject = reject
    this.#signal.addEventListener('abort', this.#onAbort, { once: true })
  }

  /** Rejects with `HTTP_ABORTED` on signal abort. */
  #onAbort = (): void => {
    if (this.#settled) return
    this.#settled = true
    this.#reject(
      createCoreError(
        CoreErrorCode.HTTP_ABORTED,
        coreErrorText.httpAborted(this.#label),
        this.#signal.reason
      )
    )
  }

  /** Resolves when underlying work completes before abort. */
  onFulfilled = (value: T): void => {
    if (this.#settled) return
    this.#settled = true
    this.#signal.removeEventListener('abort', this.#onAbort)
    this.#resolve(value)
  }

  /** Rejects when underlying work fails before abort. */
  onRejected = (reason: unknown): void => {
    if (this.#settled) return
    this.#settled = true
    this.#signal.removeEventListener('abort', this.#onAbort)
    this.#reject(reason)
  }
}

/**
 * Browser download controller handling Blob, data, HTTP URL (with progress), and resource
 * downloads.
 */
export class DownloadFeature {
  /** Most recent download metadata captured across both browser and headless Node/Bun runtimes. */
  #lastDownload: ILastDownloadRecord | undefined

  /** Returns the metadata of the most recent completed download, if any. */
  getLastDownload(): ILastDownloadRecord | undefined {
    return this.#lastDownload
  }

  /** Clears the cached last download metadata record (useful between test runs). */
  resetLastDownload(): void {
    this.#lastDownload = undefined
    if (typeof window !== 'undefined') {
      /** Window extension holding last download metadata. */
      const host = window as unknown as { __partomLastDownload?: ILastDownloadRecord }
      delete host.__partomLastDownload
    }
  }

  /**
   * Resolves download content from `blob`, `url`, `resource`, or `data`, triggers browser `<a
   * download>` delivery, revokes the temporary object URL, and returns `{ filename, bytes, ok: true
   * }`.
   */
  async start(options: IDownloadOptions): Promise<IDownloadResult> {
    if (!options.filename || options.filename.trim().length === 0) {
      throw createCoreError(
        CoreErrorCode.DOWNLOAD_FAILED,
        coreErrorText.downloadFailed('filename is required')
      )
    }

    /** Whether active user activation requirement is satisfied. */
    const activated =
      options.userActivation !== undefined
        ? options.userActivation
        : options.requireUserActivation === true
          ? hasUserActivation()
          : true
    if (!activated) {
      throw createDomError(
        DomErrorCode.WINDOW_BLOCKED,
        domErrorText.windowBlocked('activation'),
        undefined,
        { reason: 'activation' }
      )
    }

    /** Label identifying this download in abort diagnostics. */
    const abortLabel = options.url ?? options.filename
    assertNotAborted(options.signal, abortLabel)

    /** Resolved payload blob ready for browser anchor download. */
    let blob: Blob
    /** Recorded origin kind for diagnostics and headless verification. */
    let resolvedSource: string = options.source ?? 'data'
    /** Tracks whether progress already reported 100% completion. */
    let reportedComplete = false

    if (options.blob instanceof Blob) {
      resolvedSource = 'blob'
      blob = payloadToBlob(options.blob, options.mimeType)
    } else if (typeof options.url === 'string' && options.url.length > 0) {
      resolvedSource = 'url'
      /** Active HTTP transport feature used for URL download. */
      const http = options.http ?? getHttpFeature()
      /** Raw HTTP response carrying byte payload. */
      const response = await http.request<ArrayBuffer | Blob | string>(options.url, {
        method: 'GET',
        headers: options.headers,
        responseType: 'bytes',
        signal: options.signal,
        onProgress: (ev) => {
          if (options.signal?.aborted || ev.download === undefined) return
          const loaded = ev.download.loaded
          const total = ev.download.total
          const percent = computePercent(loaded, total)
          if (percent === 100) reportedComplete = true
          safeProgress(options.onProgress, { loaded, total, percent })
        }
      })
      blob = payloadToBlob(response.data, options.mimeType)
    } else if (typeof options.resource === 'function') {
      resolvedSource = 'resource'
      /** Resource loader promise raced against optional AbortSignal. */
      const data = await awaitWithAbort(
        options.resource({
          signal: options.signal,
          onProgress: (progress) => {
            if (options.signal?.aborted) return
            /** Normalized percent derived from `progress` when omitted. */
            const percent = progress.percent ?? computePercent(progress.loaded, progress.total)
            if (percent === 100) reportedComplete = true
            safeProgress(options.onProgress, {
              loaded: progress.loaded,
              total: progress.total,
              percent
            })
          }
        }),
        options.signal,
        abortLabel
      )
      blob = payloadToBlob(data, options.mimeType)
    } else if (options.data !== undefined) {
      resolvedSource = 'data'
      blob = payloadToBlob(options.data, options.mimeType)
    } else {
      throw createCoreError(
        CoreErrorCode.DOWNLOAD_FAILED,
        coreErrorText.downloadFailed('one of blob, url, resource, or data must be provided')
      )
    }

    assertNotAborted(options.signal, abortLabel)

    if (!reportedComplete) {
      safeProgress(options.onProgress, { loaded: blob.size, total: blob.size, percent: 100 })
    }
    triggerAnchorDownload(blob, options.filename)
    /** Completed download metadata snapshot. */
    const record: ILastDownloadRecord = {
      filename: options.filename,
      bytes: blob.size,
      mimeType: blob.type || options.mimeType || 'application/octet-stream',
      source: resolvedSource,
      timestamp: Date.now()
    }
    this.#lastDownload = record
    recordBrowserDownload(record)
    return { filename: options.filename, bytes: blob.size, ok: true }
  }
}

/** Singleton browser download Feature used by generated `download` event steps. */
export const downloadFeature = new DownloadFeature()
