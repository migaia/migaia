import type { CommandExits } from './command-http.ts'
import type { DemoAdminApi } from './demo-admin/api.ts'
import { DEMO_ADMIN_MOUNT } from './demo-admin/text.ts'
import { CatalogFailure, Code, failureBody } from './failure.ts'

/** Options of a running server. */
export type ICatalogServerOptions = {
  readonly allowOrigins: readonly string[]
  /** Command exits and byte routes; every other path is `404 REQUEST_INVALID`. */
  readonly exits: CommandExits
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
 * The catalog HTTP service: CORS for allowed origins, then the Demo back office API (dev only), the
 * command exits and byte routes. Removed project routes (`/p/:project/…` and the older publish,
 * draft, catalog and audit routes) fall through to `404 REQUEST_INVALID` like any unknown path.
 */
export class CatalogServer {
  /** Options. */
  readonly #options: ICatalogServerOptions

  /** Binds the server to its exits. */
  constructor(options: ICatalogServerOptions) {
    this.#options = options
  }

  /**
   * Handles one request, adding CORS headers for allowed origins. `address` is the connection
   * address (identity uses it unless a valid app client forwards the client's address).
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
                  'access-control-allow-methods': 'GET, PUT, POST',
                  'access-control-allow-headers':
                    'Authorization, Content-Type, If-None-Match, Part-App-Client, X-Asset-Name'
                }
              : {}
          })
        : demo !== undefined && segments !== undefined
          ? await demo.api.handle(request, segments.slice(DEMO_ADMIN_MOUNT.length))
          : await this.#answer(request, segments, address)
    if (allowed) {
      response.headers.set('access-control-allow-origin', origin)
      response.headers.set('access-control-expose-headers', 'ETag')
      response.headers.append('vary', 'Origin')
    }
    return response
  }

  /** Routes a request to the exits; unknown paths are `404 REQUEST_INVALID`. */
  async #answer(
    request: Request,
    segments: readonly string[] | undefined,
    address: string
  ): Promise<Response> {
    if (segments === undefined)
      return refusal(new CatalogFailure(Code.requestInvalid, { status: 400 }))
    return (
      (await this.#options.exits.handle(request, segments, address)) ??
      refusal(new CatalogFailure(Code.requestInvalid))
    )
  }
}
