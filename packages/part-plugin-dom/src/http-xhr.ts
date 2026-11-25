/**
 * Optional browser XHR implementation of the replaceable `http` Feature (`framework/browser/`).
 * Reports `{ loaded, total? }` progress for BOTH upload and download, isolates throwing progress
 * callbacks via `notifyHttpProgress`, and guarantees zero progress events arrive after abort.
 */
import {
  CoreErrorCode,
  coreErrorText,
  createCoreError,
  notifyHttpProgress,
  type IHttpFeature,
  type IHttpProgress,
  type IHttpRequestOptions,
  type IHttpResponse
} from '@migaia/part-runtime'

/** Converts an XHR `ProgressEvent` to `{ loaded, total? }` (omitting `total` when not computable). */
function toHttpProgress(event: ProgressEvent): IHttpProgress {
  return event.lengthComputable
    ? { loaded: event.loaded, total: event.total }
    : { loaded: event.loaded }
}

/** Parses an XHR response body according to the requested `responseType`. */
function parseXhrResponse<T>(xhr: XMLHttpRequest, responseType: 'json' | 'text' | 'bytes'): T {
  if (responseType === 'bytes') return xhr.response as T
  /** Raw response text payload. */
  const text = xhr.responseText
  if (responseType === 'text') return text as unknown as T
  if (text.length === 0) return undefined as unknown as T
  try {
    return JSON.parse(text) as T
  } catch {
    return text as unknown as T
  }
}

/** Encapsulates one XHR request lifecycle without nested callbacks or local named functions. */
class XhrRequestRunner<T> {
  /** Target request URL. */
  readonly #url: string
  /** Request options including method, headers, body, signal, and progress callback. */
  readonly #options: IHttpRequestOptions | undefined
  /** Underlying `XMLHttpRequest` instance. */
  readonly #xhr: XMLHttpRequest
  /** Promise resolve callback. */
  readonly #resolve: (response: IHttpResponse<T>) => void
  /** Promise reject callback. */
  readonly #reject: (reason: unknown) => void
  /** Set once request has settled or aborted so no late progress or settlement fires. */
  #settled = false

  /** Configures and sends the XHR request. */
  constructor(
    url: string,
    options: IHttpRequestOptions | undefined,
    resolve: (response: IHttpResponse<T>) => void,
    reject: (reason: unknown) => void
  ) {
    this.#url = url
    this.#options = options
    this.#resolve = resolve
    this.#reject = reject
    this.#xhr = new XMLHttpRequest()
    this.#start()
  }

  /** Attaches event listeners, checks pre-aborted signals, and dispatches the XHR send. */
  #start(): void {
    /** Requested response decoding mode. */
    const responseType = this.#options?.responseType ?? 'json'
    this.#xhr.open(this.#options?.method ?? 'GET', this.#url)
    if (responseType === 'bytes') this.#xhr.responseType = 'arraybuffer'
    for (const [key, value] of Object.entries(this.#options?.headers ?? {})) {
      this.#xhr.setRequestHeader(key, value)
    }
    this.#xhr.addEventListener('load', this.#onLoad)
    this.#xhr.addEventListener('error', this.#onError)
    this.#xhr.addEventListener('abort', this.#onXhrAbort)
    if (this.#options?.onProgress !== undefined) {
      this.#xhr.upload.addEventListener('progress', this.#onUploadProgress)
      this.#xhr.addEventListener('progress', this.#onDownloadProgress)
    }
    /** Optional caller AbortSignal. */
    const signal = this.#options?.signal
    if (signal !== undefined) {
      if (signal.aborted) {
        this.#onSignalAbort()
        return
      }
      signal.addEventListener('abort', this.#onSignalAbort, { once: true })
    }
    this.#xhr.send((this.#options?.body ?? null) as Document | XMLHttpRequestBodyInit | null)
  }

  /** Detaches all XHR and AbortSignal listeners after settlement. */
  #cleanup(): void {
    this.#xhr.removeEventListener('load', this.#onLoad)
    this.#xhr.removeEventListener('error', this.#onError)
    this.#xhr.removeEventListener('abort', this.#onXhrAbort)
    this.#xhr.upload.removeEventListener('progress', this.#onUploadProgress)
    this.#xhr.removeEventListener('progress', this.#onDownloadProgress)
    this.#options?.signal?.removeEventListener('abort', this.#onSignalAbort)
  }

  /** Handles upload progress ticks safely while request is active. */
  #onUploadProgress = (event: ProgressEvent): void => {
    if (this.#settled) return
    notifyHttpProgress(this.#options?.onProgress, { upload: toHttpProgress(event) })
  }

  /** Handles download progress ticks safely while request is active. */
  #onDownloadProgress = (event: ProgressEvent): void => {
    if (this.#settled) return
    notifyHttpProgress(this.#options?.onProgress, { download: toHttpProgress(event) })
  }

  /** Handles XHR completion and resolves or rejects according to HTTP status. */
  #onLoad = (): void => {
    if (this.#settled) return
    this.#settled = true
    this.#cleanup()
    if (this.#xhr.status >= 200 && this.#xhr.status < 300) {
      /** Decoded response body payload. */
      const data = parseXhrResponse<T>(this.#xhr, this.#options?.responseType ?? 'json')
      this.#resolve({
        ok: true,
        status: this.#xhr.status,
        statusText: this.#xhr.statusText,
        data
      })
      return
    }
    this.#reject(
      createCoreError(
        CoreErrorCode.HTTP_REQUEST_FAILED,
        coreErrorText.httpStatus(this.#xhr.status, this.#xhr.statusText)
      )
    )
  }

  /** Handles XHR network failures. */
  #onError = (): void => {
    if (this.#settled) return
    this.#settled = true
    this.#cleanup()
    this.#reject(
      createCoreError(CoreErrorCode.HTTP_NETWORK_ERROR, coreErrorText.httpNetworkError(this.#url))
    )
  }

  /** Handles XHR abort events triggered directly on the request object. */
  #onXhrAbort = (): void => {
    if (this.#settled) return
    this.#settled = true
    this.#cleanup()
    this.#reject(
      createCoreError(
        CoreErrorCode.HTTP_ABORTED,
        coreErrorText.httpAborted(this.#url),
        this.#options?.signal?.reason
      )
    )
  }

  /** Handles AbortSignal cancellation: marks settled first so zero further progress can fire. */
  #onSignalAbort = (): void => {
    if (this.#settled) return
    this.#settled = true
    this.#cleanup()
    this.#xhr.abort()
    this.#reject(
      createCoreError(
        CoreErrorCode.HTTP_ABORTED,
        coreErrorText.httpAborted(this.#url),
        this.#options?.signal?.reason
      )
    )
  }
}

/**
 * Optional browser `IHttpFeature` backed by `XMLHttpRequest`. Reports `{ loaded, total? }` progress
 * for upload and download and stops reporting immediately on abort.
 */
export const xhrHttp: IHttpFeature = {
  name: 'xhr',
  supportsProgress: true,
  request<T = unknown>(url: string, options?: IHttpRequestOptions): Promise<IHttpResponse<T>> {
    return new Promise<IHttpResponse<T>>((resolve, reject) => {
      new XhrRequestRunner<T>(url, options, resolve, reject)
    })
  }
}
