/**
 * The server half of the command transport: calls to the catalog on behalf of the editor session,
 * the forwarding whitelist below `{api}`, request header cleaning and the `Origin` check of browser
 * writes. No business rule lives here; the catalog decides every permission.
 */
import { CatalogHeader, EndingCode } from './text.ts'

/**
 * Forwardable routes below the prefix: method and path segments (`:x` matches one segment).
 * `auth.me` is forwarded because the host's persisted preference store reads the user from it.
 */
const WHITELIST: readonly { readonly method: string; readonly pattern: readonly string[] }[] = [
  { method: 'POST', pattern: ['cmd', 'auth.me'] },
  { method: 'POST', pattern: ['t', ':t', 'w', ':w', 'cmd', ':n'] },
  { method: 'GET', pattern: ['t', ':t', 'w', ':w', 'commands'] },
  { method: 'GET', pattern: ['t', ':t', 'commands'] },
  { method: 'GET', pattern: ['t', ':t', 'w', ':w', 'p', ':p', 'm', ':f'] },
  { method: 'GET', pattern: ['t', ':t', 'w', ':w', 'p', ':p', 'drafts', 'm', ':f'] },
  { method: 'GET', pattern: ['t', ':t', 'w', ':w', 'p', ':p', 'drafts', 'src', ':m'] },
  { method: 'GET', pattern: ['t', ':t', 'w', ':w', 'p', ':p', 'assets', ':h'] }
]

/** True when `segments` match a pattern of the same length. */
function matches(pattern: readonly string[], segments: readonly string[]): boolean {
  if (pattern.length !== segments.length) return false
  for (let index = 0; index < pattern.length; index += 1) {
    /** Pattern segment. */
    const part = pattern[index] as string
    if (!part.startsWith(':') && part !== segments[index]) return false
    if (segments[index] === '') return false
  }
  return true
}

/** True when the method and path (below the prefix) are on the whitelist; fixed eight entries. */
export function isForwardable(method: string, path: string): boolean {
  /** Segments of the path. */
  const segments = path.replace(/^\//, '').split('/')
  return WHITELIST.some((entry) => entry.method === method && matches(entry.pattern, segments))
}

/** True for a browser write whose `Origin` is the editor origin. */
export function originAllowed(request: Request, editorOrigin: string): boolean {
  return request.headers.get('origin') === editorOrigin
}

/** One decoded catalog answer. */
export type ICatalogAnswer = {
  readonly response: Response
  /** Decoded JSON body; `undefined` when not JSON. */
  readonly body: unknown
  /** Error code of a coded refusal. */
  readonly code?: string
  /** True when the answer ends the editor session (AUTH_REQUIRED or `TS-Session-Clear`). */
  readonly ended: boolean
}

/** Decodes a catalog response once (the body is read here). */
async function decode(response: Response): Promise<ICatalogAnswer> {
  /** Raw bytes (module and asset bytes pass through unchanged). */
  const bytes = await response.arrayBuffer()
  /** JSON body, when the answer is JSON and parses. */
  let body: unknown
  if ((response.headers.get('content-type') ?? '').includes('json'))
    try {
      body = JSON.parse(new TextDecoder().decode(bytes)) as unknown
    } catch {
      body = undefined
    }
  /** Code of a refusal. */
  const code = (body as { error?: { code?: unknown } } | undefined)?.error?.code
  return {
    response: new Response(bytes, { status: response.status, headers: response.headers }),
    body,
    ...(typeof code === 'string' ? { code } : {}),
    ended:
      code === EndingCode.authRequired || response.headers.get(CatalogHeader.sessionClear) !== null
  }
}

/** Service-level commands without side effects, safe to send again after a transport failure. */
const READ_ONLY_COMMANDS: ReadonlySet<string> = new Set(['auth.me'])

/** Request headers kept when forwarding (everything else, including `TS-*`, is dropped). */
const KEPT_HEADERS = ['content-type', 'accept'] as const

/** Calls to the catalog with the app client credential, on behalf of a session. */
export class CatalogLink {
  /** Catalog base URL without a trailing slash. */
  readonly #service: string
  /** App client credential (memory only). */
  readonly #appClient: string

  /** Holds the catalog base and the credential. */
  constructor(service: string, appClient: string) {
    this.#service = service.replace(/\/$/, '')
    this.#appClient = appClient
  }

  /** Headers of a call on behalf of a session. */
  #userHeaders(session: string, address: string): Record<string, string> {
    return {
      [CatalogHeader.authorization]: `${CatalogHeader.schemeSession}${session}`,
      [CatalogHeader.appClient]: this.#appClient,
      [CatalogHeader.clientAddress]: address
    }
  }

  /**
   * One service-level command on behalf of a session (`auth.me`, `auth.logout`). A read-only
   * command whose connection fails before any answer (a reset under load) is sent once more: the
   * editor checks the session on every request, and a lost check would answer 404 to a preview
   * module the browser never loads again. A second failure is thrown to the caller.
   */
  async command(
    name: string,
    input: unknown,
    session: string,
    address: string
  ): Promise<ICatalogAnswer> {
    /** Sends left after this one. */
    let retries = READ_ONLY_COMMANDS.has(name) ? 1 : 0
    for (;;) {
      try {
        return decode(
          await fetch(`${this.#service}/cmd/${name}`, {
            method: 'POST',
            headers: { ...this.#userHeaders(session, address), 'content-type': 'application/json' },
            body: JSON.stringify({ input })
          })
        )
      } catch (error) {
        if (retries === 0) throw error
        retries -= 1
      }
    }
  }

  /** One workspace-level command on behalf of a session (`preview.url`). */
  async workspaceCommand(
    scope: { readonly tenant: string; readonly workspace: string },
    name: string,
    input: unknown,
    session: string,
    address: string
  ): Promise<ICatalogAnswer> {
    return decode(
      await fetch(
        `${this.#service}/t/${encodeURIComponent(scope.tenant)}/w/${encodeURIComponent(scope.workspace)}/cmd/${name}`,
        {
          method: 'POST',
          headers: { ...this.#userHeaders(session, address), 'content-type': 'application/json' },
          body: JSON.stringify({ input })
        }
      )
    )
  }

  /** `editor.redeem` with the app client credential only (no user session). */
  async redeem(ticket: string, address: string): Promise<ICatalogAnswer> {
    return decode(
      await fetch(`${this.#service}/cmd/editor.redeem`, {
        method: 'POST',
        headers: {
          [CatalogHeader.authorization]: `${CatalogHeader.schemeAppClient}${this.#appClient}`,
          [CatalogHeader.clientAddress]: address,
          'content-type': 'application/json'
        },
        body: JSON.stringify({ input: { ticket } })
      })
    )
  }

  /** Forwards a whitelisted request below the prefix with cleaned headers. */
  async forward(
    request: Request,
    path: string,
    session: string,
    address: string
  ): Promise<ICatalogAnswer> {
    /** Headers kept from the browser. */
    const headers: Record<string, string> = this.#userHeaders(session, address)
    for (const name of KEPT_HEADERS) {
      /** Header value. */
      const value = request.headers.get(name)
      if (value !== null) headers[name] = value
    }
    return decode(
      await fetch(`${this.#service}${path}${new URL(request.url).search}`, {
        method: request.method,
        headers,
        ...(request.method === 'GET' ? {} : { body: await request.arrayBuffer() })
      })
    )
  }

  /** Byte read of an asset for a signed address (path from the token, never from the request). */
  async asset(path: string, session: string): Promise<Response> {
    return fetch(`${this.#service}${path}`, { headers: this.#userHeaders(session, '') })
  }

  /** Reads `GET /t/:t/w/:w/p/:p/tree` for a project scope on behalf of a session. */
  async treeRead(
    scope: { readonly tenant: string; readonly workspace: string; readonly project: string },
    session: string,
    address: string
  ): Promise<ICatalogAnswer> {
    const path = `/t/${encodeURIComponent(scope.tenant)}/w/${encodeURIComponent(scope.workspace)}/p/${encodeURIComponent(scope.project)}/tree`
    return decode(
      await fetch(`${this.#service}${path}`, {
        method: 'GET',
        headers: this.#userHeaders(session, address)
      })
    )
  }

  /** Reads raw blob bytes from `GET /t/:t/w/:w/p/:p/tree/blobs/:hash`. */
  async treeBlob(
    scope: { readonly tenant: string; readonly workspace: string; readonly project: string },
    hash: string,
    session: string,
    address: string
  ): Promise<Uint8Array | undefined> {
    const path = `/t/${encodeURIComponent(scope.tenant)}/w/${encodeURIComponent(scope.workspace)}/p/${encodeURIComponent(scope.project)}/tree/blobs/${encodeURIComponent(hash)}`
    const res = await fetch(`${this.#service}${path}`, {
      method: 'GET',
      headers: this.#userHeaders(session, address)
    }).catch(() => undefined)
    if (res === undefined || !res.ok) return undefined
    return new Uint8Array(await res.arrayBuffer())
  }

  /** Pushes UTF-8 file changes via `PUT /t/:t/w/:w/p/:p/tree`. */
  async treePush(
    scope: { readonly tenant: string; readonly workspace: string; readonly project: string },
    payload: {
      readonly base: number
      readonly changes: readonly { readonly path: string; readonly content: string }[]
      readonly deletes?: readonly string[]
    },
    session: string,
    address: string
  ): Promise<ICatalogAnswer> {
    const path = `/t/${encodeURIComponent(scope.tenant)}/w/${encodeURIComponent(scope.workspace)}/p/${encodeURIComponent(scope.project)}/tree`
    return decode(
      await fetch(`${this.#service}${path}`, {
        method: 'PUT',
        headers: { ...this.#userHeaders(session, address), 'content-type': 'application/json' },
        body: JSON.stringify(payload)
      })
    )
  }

  /** Lists permitted workspace commands via `GET /t/:t/w/:w/commands`. */
  async workspaceCommands(
    scope: { readonly tenant: string; readonly workspace: string },
    session: string,
    address: string
  ): Promise<ICatalogAnswer> {
    const path = `/t/${encodeURIComponent(scope.tenant)}/w/${encodeURIComponent(scope.workspace)}/commands`
    return decode(
      await fetch(`${this.#service}${path}`, {
        method: 'GET',
        headers: this.#userHeaders(session, address)
      })
    )
  }

  /**
   * Posts a presence note (`agent/focus`, `agent/viewing` or `preview/problem`) to `POST
   * /t/:t/w/:w/p/:p/<route>`. Presence lives in the catalog, where the hosted MCP reads it.
   */
  async presencePost(
    scope: { readonly tenant: string; readonly workspace: string; readonly project: string },
    route: string,
    payload: Readonly<Record<string, unknown>>,
    session: string,
    address: string
  ): Promise<ICatalogAnswer> {
    const path = `/t/${encodeURIComponent(scope.tenant)}/w/${encodeURIComponent(scope.workspace)}/p/${encodeURIComponent(scope.project)}/${route}`
    return decode(
      await fetch(`${this.#service}${path}`, {
        method: 'POST',
        headers: { ...this.#userHeaders(session, address), 'content-type': 'application/json' },
        body: JSON.stringify(payload)
      })
    )
  }

  /**
   * Reads a presence feed (`agent/activity` or `preview/problems`) after cursor `after` via `GET
   * /t/:t/w/:w/p/:p/<route>?after=`.
   */
  async presenceRead(
    scope: { readonly tenant: string; readonly workspace: string; readonly project: string },
    route: string,
    after: string,
    session: string,
    address: string
  ): Promise<ICatalogAnswer> {
    const path = `/t/${encodeURIComponent(scope.tenant)}/w/${encodeURIComponent(scope.workspace)}/p/${encodeURIComponent(scope.project)}/${route}?after=${encodeURIComponent(after)}`
    return decode(
      await fetch(`${this.#service}${path}`, {
        method: 'GET',
        headers: this.#userHeaders(session, address)
      })
    )
  }

  /** Reads project integrations via `GET /t/:t/w/:w/p/:p/integrations`. */
  async integrationsList(
    scope: { readonly tenant: string; readonly workspace: string; readonly project: string },
    session: string,
    address: string
  ): Promise<ICatalogAnswer> {
    const path = `/t/${encodeURIComponent(scope.tenant)}/w/${encodeURIComponent(scope.workspace)}/p/${encodeURIComponent(scope.project)}/integrations`
    return decode(
      await fetch(`${this.#service}${path}`, {
        method: 'GET',
        headers: this.#userHeaders(session, address)
      })
    )
  }

  /** Mutates one project integration via `POST /t/:t/w/:w/p/:p/integrations`. */
  async integrationsMutate(
    scope: { readonly tenant: string; readonly workspace: string; readonly project: string },
    payload: Readonly<Record<string, unknown>>,
    session: string,
    address: string
  ): Promise<ICatalogAnswer> {
    const path = `/t/${encodeURIComponent(scope.tenant)}/w/${encodeURIComponent(scope.workspace)}/p/${encodeURIComponent(scope.project)}/integrations`
    return decode(
      await fetch(`${this.#service}${path}`, {
        method: 'POST',
        headers: { ...this.#userHeaders(session, address), 'content-type': 'application/json' },
        body: JSON.stringify(payload)
      })
    )
  }
}
