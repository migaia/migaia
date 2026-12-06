/**
 * `http-api` endpoint table and deterministic HTTP interceptor pipeline
 * (`framework/core/http-api.ts`). Interceptors are insertion-ordered by `order` at registration
 * time so per-request execution is strictly O(k) with zero `.sort` calls per request.
 */
import { CoreErrorCode, createCoreError } from './error-code.ts'
import {
  getHttpFeature,
  setHttpRequestRunner,
  type IHttpRequestOptions,
  type IHttpResponse
} from './http.ts'
import { coreErrorText } from './text.ts'

/** HTTP interceptor stage name. */
export type IHttpInterceptorStage = 'request' | 'response' | 'error'

/** Mutable request envelope passed through `request`, `response`, and `error` interceptors. */
export type IHttpInterceptorRequest = {
  readonly url: string
  readonly options: IHttpRequestOptions
}

/** One registered HTTP interceptor (`stage`, deterministic `order`, and `run` handler). */
export type IHttpInterceptor =
  | {
      readonly stage: 'request'
      readonly order?: number
      readonly run: (
        req: IHttpInterceptorRequest
      ) => IHttpInterceptorRequest | Promise<IHttpInterceptorRequest>
    }
  | {
      readonly stage: 'response'
      readonly order?: number
      readonly run: <T>(
        res: IHttpResponse<T>,
        req: IHttpInterceptorRequest
      ) => IHttpResponse<T> | Promise<IHttpResponse<T>>
    }
  | {
      readonly stage: 'error'
      readonly order?: number
      readonly run: (error: unknown, req: IHttpInterceptorRequest) => unknown
    }

/**
 * Internal ordered interceptor entry with numeric priority order and insertion sequence
 * tie-breaker.
 */
type IOrderedEntry<T> = {
  readonly order: number
  readonly seq: number
  readonly interceptor: T
}

/** Monotonic registration sequence counter for stable ordering among equal `order` values. */
let nextInterceptorSeq = 0
/** Ordered `request`-stage interceptors (ascending `order`, then registration order). */
const requestInterceptors: IOrderedEntry<
  Extract<IHttpInterceptor, { readonly stage: 'request' }>
>[] = []
/** Ordered `response`-stage interceptors (ascending `order`, then registration order). */
const responseInterceptors: IOrderedEntry<
  Extract<IHttpInterceptor, { readonly stage: 'response' }>
>[] = []
/** Ordered `error`-stage interceptors (ascending `order`, then registration order). */
const errorInterceptors: IOrderedEntry<Extract<IHttpInterceptor, { readonly stage: 'error' }>>[] =
  []

/** Inserts `entry` into `list` keeping ascending `order` without calling `.sort()`. */
function insertOrdered<T>(list: IOrderedEntry<T>[], entry: IOrderedEntry<T>): void {
  /** Target insertion index preserving ascending `order` and FIFO tie-break. */
  let pos = list.length
  for (let i = 0; i < list.length; i += 1) {
    if (list[i].order > entry.order) {
      pos = i
      break
    }
  }
  list.splice(pos, 0, entry)
}

/** Removes an interceptor entry by sequence token from `list`. */
function removeBySeq<T>(list: IOrderedEntry<T>[], seq: number): void {
  for (let i = 0; i < list.length; i += 1) {
    if (list[i].seq === seq) {
      list.splice(i, 1)
      return
    }
  }
}

/**
 * Registers an HTTP interceptor in deterministic ascending `order` (default `0`). Returns an
 * unsubscribe function that removes only this registration.
 */
export function addHttpInterceptor(interceptor: IHttpInterceptor): () => void {
  /** Numeric priority order (lower runs earlier). */
  const order = interceptor.order ?? 0
  /** Unique registration sequence identifier. */
  const seq = ++nextInterceptorSeq
  if (interceptor.stage === 'request') {
    insertOrdered(requestInterceptors, { order, seq, interceptor })
    return () => removeBySeq(requestInterceptors, seq)
  }
  if (interceptor.stage === 'response') {
    insertOrdered(responseInterceptors, { order, seq, interceptor })
    return () => removeBySeq(responseInterceptors, seq)
  }
  insertOrdered(errorInterceptors, { order, seq, interceptor })
  return () => removeBySeq(errorInterceptors, seq)
}

/** Removes all registered HTTP interceptors (primarily for isolated tests). */
export function clearHttpInterceptors(): void {
  requestInterceptors.length = 0
  responseInterceptors.length = 0
  errorInterceptors.length = 0
}

/**
 * Runs only the `request`-stage interceptors, in registration order, over `request`. Stream
 * connections use it so auth and tenant headers apply to them like to ordinary requests; a throwing
 * interceptor rejects the returned promise.
 */
export async function applyRequestInterceptors(
  request: IHttpInterceptorRequest
): Promise<IHttpInterceptorRequest> {
  /** Envelope threaded through the interceptors. */
  let current = request
  for (const entry of requestInterceptors) {
    current = await entry.interceptor.run(current)
  }
  return current
}

/**
 * Executes one HTTP request through all registered `request` -> transport -> `response` / `error`
 * interceptors.
 */
export async function executeInterceptedHttp<T = unknown>(
  url: string,
  options?: IHttpRequestOptions
): Promise<IHttpResponse<T>> {
  /** Request envelope before the interceptors. */
  const envelope: IHttpInterceptorRequest = { url, options: options ?? {} }
  // Without request interceptors the transport starts in the same tick, as callers rely on.
  /** Request envelope after every `request` interceptor. */
  const current =
    requestInterceptors.length === 0 ? envelope : await applyRequestInterceptors(envelope)
  try {
    /** Raw response returned by the active `http` Feature. */
    let response = await getHttpFeature().request<T>(current.url, current.options)
    for (const entry of responseInterceptors) {
      response = await entry.interceptor.run(response, current)
    }
    return response
  } catch (error) {
    /** Error threaded through `error` interceptors; an interceptor may transform or recover. */
    let currentError: unknown = error
    for (const entry of errorInterceptors) {
      currentError = await entry.interceptor.run(currentError, current)
    }
    throw currentError
  }
}

setHttpRequestRunner(executeInterceptedHttp)

/** Endpoint declaration inside `defineHttpApi`. */
export type IHttpEndpointSpec = {
  readonly method?: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE'
  readonly path: string
  readonly headers?: Readonly<Record<string, string>>
  readonly responseType?: 'json' | 'text' | 'bytes'
}

/** Per-call options accepted by an endpoint generated by `defineHttpApi`. */
export type IHttpApiCallOptions = {
  readonly params?: Readonly<Record<string, string | number>>
  readonly query?: Readonly<Record<string, string | number | boolean | undefined>>
  readonly body?: unknown
  readonly headers?: Readonly<Record<string, string>>
  readonly signal?: AbortSignal
  readonly onProgress?: IHttpRequestOptions['onProgress']
}

/** Options accepted by `defineHttpApi`. */
export type IHttpApiOptions = {
  readonly baseUrl?: string
  readonly headers?: Readonly<Record<string, string>>
}

/** Callable API table returned by `defineHttpApi`. */
export type IHttpApiClient<T extends Readonly<Record<string, IHttpEndpointSpec>>> = {
  readonly [K in keyof T]: <R = unknown>(call?: IHttpApiCallOptions) => Promise<IHttpResponse<R>>
}

/** Substitutes `:param` placeholders and appends optional query parameters to an endpoint URL. */
function buildEndpointUrl(
  name: string,
  baseUrl: string,
  path: string,
  params?: Readonly<Record<string, string | number>>,
  query?: Readonly<Record<string, string | number | boolean | undefined>>
): string {
  /** Path with `:param` tokens replaced by encoded parameter values. */
  const resolved = path.replace(/:([A-Za-z0-9_]+)/g, (_full, key: string) => {
    if (params === undefined || !(key in params)) {
      throw createCoreError(
        CoreErrorCode.HTTP_API_ERROR,
        coreErrorText.httpApiError(name, `missing path param "${key}"`)
      )
    }
    return encodeURIComponent(String(params[key]))
  })
  /** Combined URL before optional query string. */
  const full = baseUrl ? `${baseUrl.replace(/\/$/, '')}/${resolved.replace(/^\//, '')}` : resolved
  if (query === undefined) return full
  /** Encoded `key=value` query segments. */
  const search = new URLSearchParams()
  for (const [k, v] of Object.entries(query)) {
    if (v !== undefined) search.append(k, String(v))
  }
  /** Serialized query string without leading `?`. */
  const qs = search.toString()
  if (qs.length === 0) return full
  return full.includes('?') ? `${full}&${qs}` : `${full}?${qs}`
}

/** Invokes one declared `http-api` endpoint through the intercepted active `http` Feature. */
function invokeEndpoint<R>(
  name: string,
  spec: IHttpEndpointSpec,
  baseUrl: string,
  baseHeaders: Readonly<Record<string, string>> | undefined,
  call?: IHttpApiCallOptions
): Promise<IHttpResponse<R>> {
  /** Resolved endpoint URL with path params and query string applied. */
  const url = buildEndpointUrl(name, baseUrl, spec.path, call?.params, call?.query)
  /** Merged request headers (`baseHeaders` -> `spec.headers` -> `call.headers`). */
  const headers: Record<string, string> = {
    ...baseHeaders,
    ...spec.headers,
    ...call?.headers
  }
  /** Serialized request body when caller passes a plain object/value. */
  let body: BodyInit | null | undefined
  if (call?.body !== undefined) {
    if (
      typeof call.body === 'string' ||
      call.body instanceof FormData ||
      call.body instanceof URLSearchParams ||
      call.body instanceof Blob ||
      call.body instanceof ArrayBuffer
    ) {
      body = call.body
    } else {
      body = JSON.stringify(call.body)
      if (!('content-type' in headers) && !('Content-Type' in headers)) {
        headers['Content-Type'] = 'application/json'
      }
    }
  }
  return executeInterceptedHttp<R>(url, {
    method: spec.method ?? 'GET',
    headers,
    body,
    signal: call?.signal,
    responseType: spec.responseType,
    onProgress: call?.onProgress
  })
}

/**
 * Declares a typed `http-api` endpoint table routed through the active `http` Feature and
 * interceptors.
 */
export function defineHttpApi<T extends Readonly<Record<string, IHttpEndpointSpec>>>(
  endpoints: T,
  options?: IHttpApiOptions
): IHttpApiClient<T> {
  /** Optional base URL prepended to relative endpoint paths. */
  const baseUrl = options?.baseUrl ?? ''
  /** Generated client object mapping endpoint names to request runners. */
  const client: Record<
    string,
    <R = unknown>(call?: IHttpApiCallOptions) => Promise<IHttpResponse<R>>
  > = {}
  for (const [name, spec] of Object.entries(endpoints)) {
    client[name] = <R = unknown>(call?: IHttpApiCallOptions) =>
      invokeEndpoint<R>(name, spec, baseUrl, options?.headers, call)
  }
  return client as IHttpApiClient<T>
}
