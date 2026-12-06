import {
  encodeHeaderText,
  isRecord,
  TS_BROWSER_REQUEST_HEADERS,
  TS_BROWSER_RESPONSE_HEADERS,
  TS_REQUEST_ID_PATTERN,
  TsHeader
} from '@migaia/part-contract'
import type { CommandExits } from './command-http.ts'
import type { DemoAdminApi } from './demo-admin/api.ts'
import type { OpsNoteHub } from './demo-admin/notes.ts'
import { DEMO_ADMIN_MOUNT } from './demo-admin/text.ts'
import { CatalogFailure, Code, failureBody } from './failure.ts'
import { OPENAPI_JSON, OPENAPI_PATH } from './openapi-text.ts'

/** Options of a running server. */
export type ICatalogServerOptions = {
  readonly allowOrigins: readonly string[]
  /** Command exits and byte routes; every other path is `404 REQUEST_INVALID`. */
  readonly exits: CommandExits
  /** The OpenAPI document as JSON text, served at `GET /openapi.json` without a credential. */
  readonly openapi: () => string
  /**
   * The Demo back office API and the browser origins that may read it. Present on a dev service
   * only; without it the mount path is an unknown path.
   */
  readonly demo?: { readonly api: DemoAdminApi; readonly origins: readonly string[] }
}

/** JSON error response of a refusal. */
function refusal(failure: CatalogFailure): Response {
  return new Response(JSON.stringify(failureBody(failure)), {
    status: failure.status,
    headers: { 'content-type': 'application/json' }
  })
}

/** Methods a browser on an allowed origin may use; the routes use no other. */
const CORS_METHODS = 'GET, PUT, POST'

/**
 * Gives a JSON failure its `TS-Error-Code` and `TS-Error-Message` from the code and message of its
 * body, so every route and the Demo back office API carry them without setting them one by one.
 */
async function withErrorHeaders(response: Response): Promise<Response> {
  if (response.status < 400 || !(response.headers.get('content-type') ?? '').includes('json'))
    return response
  /** Body of the failure; the service wraps the error, the Demo back office API does not. */
  const body: unknown = await response.clone().json()
  /** Object holding `code` and `message`. */
  const error = isRecord(body) && isRecord(body.error) ? body.error : body
  if (!isRecord(error) || typeof error.code !== 'string' || typeof error.message !== 'string')
    return response
  response.headers.set(TsHeader.errorCode, error.code)
  response.headers.set(TsHeader.errorMessage, encodeHeaderText(error.message))
  return response
}

/** Whether `segments` is a path under the Demo back office API mount. */
function isDemoPath(segments: readonly string[] | undefined): segments is readonly string[] {
  return segments?.[0] === DEMO_ADMIN_MOUNT[0] && segments[1] === DEMO_ADMIN_MOUNT[1]
}

/** Decoded path segments, or undefined for a malformed escape. */
function segmentsOf(url: string): string[] | undefined {
  try {
    return new URL(url).pathname.split('/').filter(Boolean).map(decodeURIComponent)
  } catch {
    return undefined
  }
}

/**
 * The catalog HTTP service: CORS for allowed origins, then the OpenAPI document, the Demo back
 * office API (dev only), the command exits and byte routes. Removed project routes (`/p/:project/…`
 * and the older publish, draft, catalog and audit routes) fall through to `404 REQUEST_INVALID`
 * like any unknown path.
 */
export class CatalogServer {
  /** Options. */
  readonly #options: ICatalogServerOptions

  /** Binds the server to its exits. */
  constructor(options: ICatalogServerOptions) {
    this.#options = options
  }

  /**
   * Handles one request. Every answer carries `TS-Request-Id` (the caller's when well formed, a new
   * one otherwise) and a JSON failure carries `TS-Error-Code` and `TS-Error-Message`. An allowed
   * origin also gets the CORS headers, with the header lists of the contract package. `address` is
   * the connection address (identity uses it unless a valid app client forwards the client's
   * address).
   */
  async handle(request: Request, address = ''): Promise<Response> {
    /** Path segments, or undefined for a malformed escape. */
    const segments = segmentsOf(request.url)
    /** The Demo back office API, when the path is under its mount. */
    const demo = isDemoPath(segments) ? this.#options.demo : undefined
    /** Request origin. */
    const origin = request.headers.get('origin')
    /** Whether the origin is allowed. */
    const allowed =
      origin !== null && (demo?.origins ?? this.#options.allowOrigins).includes(origin)
    /** Response before CORS headers. */
    const response =
      request.method === 'OPTIONS'
        ? new Response(null, {
            status: 204,
            headers: allowed
              ? {
                  'access-control-allow-methods': CORS_METHODS,
                  'access-control-allow-headers': TS_BROWSER_REQUEST_HEADERS.join(', ')
                }
              : {}
          })
        : await withErrorHeaders(
            demo !== undefined && segments !== undefined
              ? await demo.api.handle(request, segments.slice(DEMO_ADMIN_MOUNT.length))
              : await this.#answer(request, segments, address)
          )
    /** Request id the caller sent. */
    const sentId = request.headers.get(TsHeader.requestId) ?? ''
    response.headers.set(
      TsHeader.requestId,
      TS_REQUEST_ID_PATTERN.test(sentId) ? sentId : crypto.randomUUID()
    )
    if (allowed) {
      response.headers.set('access-control-allow-origin', origin)
      response.headers.set('access-control-expose-headers', TS_BROWSER_RESPONSE_HEADERS.join(', '))
      response.headers.append('vary', 'Origin')
    }
    return response
  }

  /** Ops notes channel of the Demo back office API; undefined outside dev mode. */
  get notes(): OpsNoteHub | undefined {
    return this.#options.demo?.api.notes
  }

  /**
   * Answer to an ops notes upgrade that must not upgrade: `404` outside dev mode, `403` for an
   * untrusted browser origin. Undefined when the caller may upgrade the connection.
   */
  async refuseNotes(request: Request): Promise<Response | undefined> {
    /** Demo back office API, present in dev mode. */
    const demo = this.#options.demo
    if (demo === undefined) return this.handle(request)
    /** Refusal for the origin. */
    const refusal = demo.api.refuseNotes(request.headers.get('origin'), demo.origins)
    return refusal === undefined ? undefined : withErrorHeaders(refusal)
  }

  /** Ends the open streams of the Demo back office API; call before the HTTP server stops. */
  close(): void {
    this.#options.demo?.api.close()
  }

  /** Routes a request to the exits; unknown paths are `404 REQUEST_INVALID`. */
  async #answer(
    request: Request,
    segments: readonly string[] | undefined,
    address: string
  ): Promise<Response> {
    if (segments === undefined)
      return refusal(new CatalogFailure(Code.requestInvalid, { status: 400 }))
    if (segments.length === 1 && segments[0] === OPENAPI_PATH && request.method === 'GET')
      return new Response(this.#options.openapi(), {
        headers: { 'content-type': OPENAPI_JSON }
      })
    return (
      (await this.#options.exits.handle(request, segments, address)) ??
      refusal(new CatalogFailure(Code.requestInvalid))
    )
  }
}
