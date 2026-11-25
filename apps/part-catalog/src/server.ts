import type { CommandExits } from './command-http.ts'
import { CatalogFailure, Code, failureBody } from './failure.ts'

/** Options of a running server. */
export type ICatalogServerOptions = {
  readonly allowOrigins: readonly string[]
  /** Command exits and byte routes; every other path is `404 REQUEST_INVALID`. */
  readonly exits: CommandExits
}

/** JSON error response of a refusal. */
function refusal(failure: CatalogFailure): Response {
  return new Response(JSON.stringify(failureBody(failure)), {
    status: failure.status,
    headers: { 'content-type': 'application/json' }
  })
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
 * The catalog HTTP service: CORS for allowed origins, then the command exits and byte routes.
 * Removed project routes (`/p/:project/…` and the older publish, draft, catalog and audit routes)
 * fall through to `404 REQUEST_INVALID` like any unknown path.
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
    /** Request origin. */
    const origin = request.headers.get('origin')
    /** Whether the origin is allowed. */
    const allowed = origin !== null && this.#options.allowOrigins.includes(origin)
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
        : await this.#answer(request, address)
    if (allowed) {
      response.headers.set('access-control-allow-origin', origin)
      response.headers.set('access-control-expose-headers', 'ETag')
      response.headers.append('vary', 'Origin')
    }
    return response
  }

  /** Routes a request to the exits; unknown paths are `404 REQUEST_INVALID`. */
  async #answer(request: Request, address: string): Promise<Response> {
    /** Path segments. */
    const segments = segmentsOf(request.url)
    if (segments === undefined)
      return refusal(new CatalogFailure(Code.requestInvalid, { status: 400 }))
    return (
      (await this.#options.exits.handle(request, segments, address)) ??
      refusal(new CatalogFailure(Code.requestInvalid))
    )
  }
}
