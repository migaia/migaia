/**
 * `CatalogRelay`: the forwarding half of the console server. It forwards a fixed whitelist below
 * `/api` to the catalog byte for byte, checks the `Origin` of writes, strips browser credentials,
 * chooses the console's own credential by whether the request carries a session cookie, and turns
 * the catalog's session headers into the `part_console_sid` cookie. No business rule lives here;
 * the catalog decides every permission.
 */
import { TsHeader } from '@migaia/part-contract'
import { ERROR_SOURCE, PartConsoleErrorCode, type IPartConsoleErrorCode } from './error-code.ts'
import {
  API_PREFIX,
  CatalogHeader,
  COOKIE_ATTRIBUTES,
  ConsoleServerText,
  ConsoleSessionHeader,
  SESSION_COOKIE
} from './text.ts'

/** One whitelist entry: methods and path segments below the prefix (`:x` matches one segment). */
type IRoute = { readonly methods: readonly string[]; readonly pattern: readonly string[] }

/** The forwarding whitelist (fixed size, O(1) scan per request). */
const WHITELIST: readonly IRoute[] = [
  { methods: ['POST'], pattern: ['cmd', ':n'] },
  { methods: ['GET'], pattern: ['commands'] },
  { methods: ['POST'], pattern: ['t', ':t', 'cmd', ':n'] },
  { methods: ['GET'], pattern: ['t', ':t', 'commands'] },
  { methods: ['POST'], pattern: ['t', ':t', 'w', ':w', 'cmd', ':n'] },
  { methods: ['GET'], pattern: ['t', ':t', 'w', ':w', 'commands'] },
  { methods: ['GET'], pattern: ['t', ':t', 'w', ':w', 'monorepo'] },
  { methods: ['POST'], pattern: ['t', ':t', 'w', ':w', 'p', ':p', 'cmd', ':n'] },
  { methods: ['PUT'], pattern: ['me', 'avatar', ':h'] },
  { methods: ['GET'], pattern: ['avatars', ':u', ':h'] },
  { methods: ['PUT', 'GET'], pattern: ['t', ':t', 'w', ':w', 'p', ':p', 'assets', ':h'] },
  { methods: ['GET', 'PUT'], pattern: ['t', ':t', 'w', ':w', 'p', ':p', 'tree'] },
  { methods: ['GET'], pattern: ['t', ':t', 'w', ':w', 'p', ':p', 'tree', 'blobs', ':h'] },
  { methods: ['GET'], pattern: ['t', ':t', 'w', ':w', 'p', ':p', 'map'] },
  { methods: ['GET'], pattern: ['t', ':t', 'w', ':w', 'p', ':p', 'map', 'node'] },
  { methods: ['GET', 'POST'], pattern: ['t', ':t', 'w', ':w', 'p', ':p', 'agent', 'focus'] },
  { methods: ['GET'], pattern: ['t', ':t', 'w', ':w', 'p', ':p', 'agent', 'activity'] },
  { methods: ['GET'], pattern: ['t', ':t', 'w', ':w', 'p', ':p', 'material-center'] },
  { methods: ['GET'], pattern: ['t', ':t', 'w', ':w', 'p', ':p', 'material-center', 'detail'] },
  { methods: ['GET', 'POST'], pattern: ['t', ':t', 'w', ':w', 'p', ':p', 'integrations'] },
  { methods: ['GET'], pattern: ['platform', 'integrations'] },
  { methods: ['PUT'], pattern: ['platform', 'integrations', ':id'] },
  { methods: ['POST'], pattern: ['t', ':t', 'w', ':w', 'p', ':p', 'copy'] },
  { methods: ['GET', 'POST'], pattern: ['t', ':t', 'w', ':w', 'p', ':p', 'builds'] },
  {
    methods: ['GET', 'POST', 'DELETE'],
    pattern: ['t', ':t', 'w', ':w', 'p', ':p', 'dev-sessions']
  },
  { methods: ['PUT'], pattern: ['t', ':t', 'w', ':w', 'p', ':p', 'env', ':e'] },
  { methods: ['GET'], pattern: ['t', ':t', 'w', ':w', 'p', ':p', 'env', ':e', 'artifact'] },
  { methods: ['GET'], pattern: ['t', ':t', 'w', ':w', 'p', ':p', 'envs', ':env'] },
  { methods: ['GET'], pattern: ['t', ':t', 'w', ':w', 'p', ':p', 'envs', ':env', '...rest'] },
  { methods: ['POST'], pattern: ['t', ':t', 'w', ':w', 'p', ':p', 'env', ':e', 'publish'] },
  { methods: ['POST'], pattern: ['t', ':t', 'w', ':w', 'p', ':p', 'env', ':e', 'promote'] },
  { methods: ['POST'], pattern: ['t', ':t', 'w', ':w', 'p', ':p', 'env', ':e', 'rollback'] },
  { methods: ['GET', 'POST'], pattern: ['t', ':t', 'presets'] }
]

/** Browser request headers forwarded unchanged (everything else is dropped). */
const KEPT_REQUEST_HEADERS = [
  'content-type',
  'content-length',
  'accept',
  'idempotency-key',
  'origin',
  TsHeader.assetName,
  TsHeader.requestId
] as const

/** Catalog response headers returned to the browser (everything else is dropped). */
const KEPT_RESPONSE_HEADERS = [
  'content-type',
  'content-length',
  'cache-control',
  'etag',
  'retry-after',
  TsHeader.errorCode,
  TsHeader.errorMessage,
  TsHeader.requestId
] as const

/** HTTP statuses of the console's own refusals. */
const RefusalStatus = { notFound: 404, forbidden: 403, badGateway: 502 } as const

/** Methods that are not writes and skip the origin check. */
const READ_METHODS: ReadonlySet<string> = new Set(['GET', 'HEAD'])

/**
 * True when one raw (still encoded) segment is a single safe segment: not empty, no encoded `/` or
 * `\`, and not a dot segment once decoded.
 */
function isSafeSegment(raw: string): boolean {
  if (raw === '' || /%2f|%5c/i.test(raw)) return false
  /** Decoded form. */
  let decoded: string
  try {
    decoded = decodeURIComponent(raw)
  } catch {
    return false
  }
  return decoded !== '.' && decoded !== '..'
}

/**
 * True when `segments` match `pattern` (supporting trailing `...rest` prefix wildcard matching one
 * or more safe segments). Linear in the pattern length.
 */
function matches(pattern: readonly string[], segments: readonly string[]): boolean {
  const hasRest = pattern.length > 0 && pattern[pattern.length - 1]!.startsWith('...')
  if (hasRest) {
    if (segments.length < pattern.length) return false
  } else if (pattern.length !== segments.length) {
    return false
  }
  const fixedLen = hasRest ? pattern.length - 1 : pattern.length
  for (let index = 0; index < fixedLen; index += 1) {
    /** Pattern segment. */
    const part = pattern[index] as string
    if (!part.startsWith(':') && part !== segments[index]) return false
  }
  return true
}

/**
 * True when `method` and the raw path below the prefix are on the whitelist with safe segments. The
 * whitelist has a fixed size, so the scan is constant time per request.
 */
export function isWhitelisted(method: string, rawPath: string): boolean {
  /** Raw segments below the prefix (trailing slash normalized for static site index paths). */
  const segments = rawPath.replace(/^\/|\/$/g, '').split('/')
  if (!segments.every(isSafeSegment)) return false
  return WHITELIST.some(
    (route) => route.methods.includes(method) && matches(route.pattern, segments)
  )
}

/** Coded refusal body shaped like a catalog refusal, so the page decodes it the same way. */
export function refusal(status: number, code: IPartConsoleErrorCode, message: string): Response {
  return new Response(JSON.stringify({ error: { source: ERROR_SOURCE, code, message } }), {
    status,
    headers: { 'content-type': 'application/json' }
  })
}

/** Session id carried by the request's `part_console_sid` cookie; other cookies are ignored. */
export function sessionOf(request: Request): string | undefined {
  /** Cookie header. */
  const header = request.headers.get('cookie') ?? ''
  for (const part of header.split(';')) {
    /** Name and value. */
    const [name, ...rest] = part.trim().split('=')
    if (name === SESSION_COOKIE) return rest.join('=') || undefined
  }
  return undefined
}

/** `Set-Cookie` value issuing or re-issuing the session for `maxAge` seconds. */
function setCookie(session: string, maxAge: string): string {
  return `${SESSION_COOKIE}=${session}; ${COOKIE_ATTRIBUTES}; Max-Age=${Number(maxAge) | 0}`
}

/** `Set-Cookie` value clearing the session. */
function clearCookie(): string {
  return `${SESSION_COOKIE}=; ${COOKIE_ATTRIBUTES}; Max-Age=0`
}

/**
 * Cookie change implied by the catalog's session headers, looking at the headers only: an issued id
 * first, then a clear, then a slide of the request's own session; `undefined` for no change.
 */
function cookieChange(answer: Response, session: string | undefined): string | undefined {
  /** Issued id. */
  const issued = answer.headers.get(ConsoleSessionHeader.set)
  /** Lifetime. */
  const maxAge = answer.headers.get(ConsoleSessionHeader.maxAge)
  if (issued !== null && issued !== '' && maxAge !== null) return setCookie(issued, maxAge)
  if (answer.headers.get(ConsoleSessionHeader.clear) !== null) return clearCookie()
  if (maxAge !== null && session !== undefined) return setCookie(session, maxAge)
  return undefined
}

/** Who and where a forwarded request comes from. */
export type IRelayClient = {
  /** Connection address of the browser. */
  readonly address: string
}

/** Loopback hostnames that must reach the local catalog directly rather than an ambient proxy. */
const LOOPBACK_HOSTS: ReadonlySet<string> = new Set(['127.0.0.1', 'localhost', '::1', '[::1]'])

/** Appends `host` to one comma-separated proxy bypass variable when not already listed. */
function addNoProxyHost(current: string | undefined, host: string): string {
  /** Existing trimmed entries. */
  const entries = (current ?? '')
    .split(',')
    .map((entry) => entry.trim())
    .filter((entry) => entry !== '')
  if (entries.includes(host)) return entries.join(',')
  return [...entries, host].join(',')
}

/**
 * Ensures Bun's `fetch` bypasses ambient `HTTP_PROXY` settings when the configured catalog URL
 * points to loopback; otherwise a local proxy can return an uncoded empty 502 instead of failing
 * the connection and letting the relay answer with `CONSOLE_UPSTREAM_UNAVAILABLE`.
 */
function ensureLoopbackBypass(service: string): void {
  /** Parsed hostname of the catalog URL. */
  let hostname: string
  try {
    hostname = new URL(service).hostname.toLowerCase()
  } catch {
    return
  }
  if (!LOOPBACK_HOSTS.has(hostname)) return
  /** Normalized host without IPv6 brackets. */
  const host = hostname.startsWith('[') && hostname.endsWith(']') ? hostname.slice(1, -1) : hostname
  process.env.NO_PROXY = addNoProxyHost(process.env.NO_PROXY, host)
  if (process.env.no_proxy !== undefined)
    process.env.no_proxy = addNoProxyHost(process.env.no_proxy, host)
}

/** Forwards whitelisted requests to the catalog; see the module comment. */
export class CatalogRelay {
  /** Catalog base URL without a trailing slash. */
  readonly #service: string
  /** App client credential of the console (memory only). */
  readonly #appClient: string

  /** Holds the catalog base and the credential. */
  constructor(service: string, appClient: string) {
    this.#service = service.replace(/\/$/, '')
    this.#appClient = appClient
    ensureLoopbackBypass(this.#service)
  }

  /**
   * Forwards one request whose path starts with `/api/`: whitelist, origin check, header cleaning
   * and credential, streamed body under `signal`, session cookie, response header cleaning. An
   * unreachable catalog answers 502; the original error goes to the server log only.
   */
  async forward(request: Request, client: IRelayClient, signal: AbortSignal): Promise<Response> {
    /** Request URL. */
    const url = new URL(request.url)
    /** Raw path below the prefix. */
    const rawPath = url.pathname.slice(API_PREFIX.length)
    if (!isWhitelisted(request.method, rawPath))
      return refusal(
        RefusalStatus.notFound,
        PartConsoleErrorCode.apiRouteUnknown,
        ConsoleServerText.apiRouteUnknown
      )
    if (request.method === 'GET' && /^\/t\/[^/]+\/w\/[^/]+\/p\/[^/]+\/envs\/[^/]+$/.test(rawPath)) {
      return new Response(null, {
        status: 302,
        headers: { location: `${url.pathname}/${url.search}` }
      })
    }
    if (!READ_METHODS.has(request.method) && request.headers.get('origin') !== url.origin)
      return refusal(
        RefusalStatus.forbidden,
        PartConsoleErrorCode.originRejected,
        ConsoleServerText.originRejected
      )
    /** Session of the request. */
    const session = sessionOf(request)
    /** Catalog answer (preserves trailing slash for `/envs/:env/` static site routes). */
    let answer: Response
    try {
      answer = await fetch(`${this.#service}${rawPath}${url.search}`, {
        method: request.method,
        headers: this.#headers(request, client, session),
        signal,
        ...(READ_METHODS.has(request.method) ? {} : { body: request.body, duplex: 'half' })
      } as RequestInit)
    } catch (error) {
      console.error(ConsoleServerText.upstreamLog, (error as Error).message)
      return refusal(
        RefusalStatus.badGateway,
        PartConsoleErrorCode.upstreamUnavailable,
        ConsoleServerText.upstreamUnavailable
      )
    }
    return this.#toBrowser(answer, session)
  }

  /** Upstream request headers: kept browser headers, client address and agent, credential. */
  #headers(request: Request, client: IRelayClient, session: string | undefined): Headers {
    /** Headers sent to the catalog. */
    const headers = new Headers()
    for (const name of KEPT_REQUEST_HEADERS) {
      /** Browser value. */
      const value = request.headers.get(name)
      if (value !== null) headers.set(name, value)
    }
    headers.set(CatalogHeader.clientAddress, client.address)
    headers.set(CatalogHeader.clientAgent, request.headers.get('user-agent') ?? '')
    if (session === undefined)
      headers.set(CatalogHeader.authorization, `${CatalogHeader.schemeAppClient}${this.#appClient}`)
    else {
      headers.set(CatalogHeader.authorization, `${CatalogHeader.schemeSession}${session}`)
      headers.set(CatalogHeader.appClient, this.#appClient)
    }
    return headers
  }

  /** Browser response: allowed headers, the cookie change, the streamed body and the status. */
  #toBrowser(answer: Response, session: string | undefined): Response {
    /** Browser headers. */
    const headers = new Headers()
    for (const name of KEPT_RESPONSE_HEADERS) {
      /** Catalog value. */
      const value = answer.headers.get(name)
      if (value !== null) headers.set(name, value)
    }
    /** Cookie change. */
    const cookie = cookieChange(answer, session)
    if (cookie !== undefined) headers.set('set-cookie', cookie)
    return new Response(answer.body, { status: answer.status, headers })
  }
}
