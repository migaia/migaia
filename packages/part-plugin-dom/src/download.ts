/**
 * Browser file download Feature (`framework/browser/download.ts`, Browser R11): Supports
 * downloading from a `Blob`, raw string/CSV/byte data, a URL via the active `http` Feature (with `{
 * loaded, total, percent }` progress reporting), or an async resource call. Triggers a browser `<a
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

/** Normalized download progress reported by `DownloadFeature.start`. */
export type IDownloadProgress = {
  readonly loaded: number
  readonly total?: number
  readonly percent?: number
}

/** Options accepted by `DownloadFeature.start`. */
export type IDownloadOptions = {
  readonly source?: 'blob' | 'url' | 'resource' | 'data'
  readonly blob?: Blob
  readonly data?: unknown
  readonly mimeType?: string
  readonly url?: string
  readonly headers?: Readonly<Record<string, string>>
  readonly resource?: () => Promise<unknown>
  readonly filename: string
  readonly http?: IHttpFeature
  readonly signal?: AbortSignal
  readonly onProgress?: (progress: IDownloadProgress) => void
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
          if (ev.download === undefined) return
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
      /** Payload returned by the resource operation. */
      const data = await options.resource()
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
