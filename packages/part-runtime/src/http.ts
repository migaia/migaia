/**
 * Replaceable `http` Feature contract and default `fetchHttp` implementation (`part.runtime`).
 * Default `fetchHttp` reports NO progress; projects needing upload/download progress register
 * `xhrHttp` from `framework/browser/http-xhr.ts` via `setHttpFeature`.
 */
import { CoreErrorCode, createCoreError, reportError } from './error-code.ts'
import { coreErrorText } from './text.ts'

/** Single-direction byte progress counters (`total` omitted when length is not computable). */
export type IHttpProgress = {
  readonly loaded: number
  readonly total?: number
}

/** Upload and/or download progress update reported by an `IHttpFeature` implementation. */
export type IHttpProgressEvent = {
  readonly upload?: IHttpProgress
  readonly download?: IHttpProgress
}

/** Options accepted by `IHttpFeature.request`. */
export type IHttpRequestOptions = {
  readonly method?: string
  readonly headers?: Readonly<Record<string, string>>
  readonly body?: BodyInit | null
  readonly signal?: AbortSignal
  readonly responseType?: 'json' | 'text' | 'bytes'
  readonly onProgress?: (progress: IHttpProgressEvent) => void
}

/** Normalized HTTP response returned by every `IHttpFeature` implementation. */
export type IHttpResponse<T = unknown> = {
  readonly ok: boolean
  readonly status: number
  readonly statusText: string
  readonly data: T
}

/** Replaceable HTTP transport feature contract. */
export type IHttpFeature = {
  readonly name: string
  readonly supportsProgress: boolean
  request<T = unknown>(url: string, options?: IHttpRequestOptions): Promise<IHttpResponse<T>>
}

/** Invokes a progress callback safely; any thrown error is reported and never aborts the request. */
export function notifyHttpProgress(
  callback: ((progress: IHttpProgressEvent) => void) | undefined,
  event: IHttpProgressEvent
): void {
  if (callback === undefined) return
  try {
    callback(event)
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

/** Parses a Fetch `Response` body according to the requested `responseType`. */
async function readFetchBody<T>(
  response: Response,
  responseType: 'json' | 'text' | 'bytes'
): Promise<T> {
  if (responseType === 'bytes') return (await response.arrayBuffer()) as unknown as T
  /** Raw response body text. */
  const text = await response.text()
  if (responseType === 'text') return text as unknown as T
  if (text.length === 0) return undefined as unknown as T
  try {
    return JSON.parse(text) as T
  } catch {
    return text as unknown as T
  }
}

/** True when an error represents a DOM/Fetch abort rejection. */
function isAbortError(error: unknown): boolean {
  return error instanceof Error && error.name === 'AbortError'
}

/**
 * Default `IHttpFeature` backed by standard `fetch`. Intentionally reports NO upload or download
 * progress (`supportsProgress: false`).
 */
export const fetchHttp: IHttpFeature = {
  name: 'fetch',
  supportsProgress: false,
  async request<T = unknown>(
    url: string,
    options?: IHttpRequestOptions
  ): Promise<IHttpResponse<T>> {
    /** HTTP response from the native Fetch API. */
    let response: Response
    try {
      response = await fetch(url, {
        method: options?.method ?? 'GET',
        headers: options?.headers,
        body: options?.body,
        signal: options?.signal
      })
    } catch (error) {
      if (isAbortError(error) || options?.signal?.aborted)
        throw createCoreError(CoreErrorCode.HTTP_ABORTED, coreErrorText.httpAborted(url), error)
      throw createCoreError(
        CoreErrorCode.HTTP_NETWORK_ERROR,
        coreErrorText.httpNetworkError(url),
        error
      )
    }
    if (!response.ok)
      throw createCoreError(
        CoreErrorCode.HTTP_REQUEST_FAILED,
        coreErrorText.httpStatus(response.status, response.statusText)
      )
    /** Parsed response payload. */
    const data = await readFetchBody<T>(response, options?.responseType ?? 'json')
    return { ok: response.ok, status: response.status, statusText: response.statusText, data }
  }
}

/** Active `http` Feature registered for the runtime (defaults to `fetchHttp`). */
let activeHttpFeature: IHttpFeature = fetchHttp

/** Returns the currently active `IHttpFeature` implementation. */
export function getHttpFeature(): IHttpFeature {
  return activeHttpFeature
}

/** Replaces the active `IHttpFeature` implementation (for example switching to `xhrHttp`). */
export function setHttpFeature(feature: IHttpFeature): void {
  activeHttpFeature = feature
}

/** Optional request pipeline hook registered by `http-api.ts` for interceptor execution. */
let interceptedRunner:
  | (<T = unknown>(url: string, options?: IHttpRequestOptions) => Promise<IHttpResponse<T>>)
  | undefined

/** Registers the interceptor-aware HTTP runner used by `httpRequest`. */
export function setHttpRequestRunner(
  runner:
    | (<T = unknown>(url: string, options?: IHttpRequestOptions) => Promise<IHttpResponse<T>>)
    | undefined
): void {
  interceptedRunner = runner
}

/**
 * Issues an HTTP request using the currently active `IHttpFeature` (and any registered
 * interceptors).
 */
export function httpRequest<T = unknown>(
  url: string,
  options?: IHttpRequestOptions
): Promise<IHttpResponse<T>> {
  if (interceptedRunner !== undefined) return interceptedRunner<T>(url, options)
  return activeHttpFeature.request<T>(url, options)
}
