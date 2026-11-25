/**
 * The 5174 editor server: static page and bundle, entry ticket redemption, the session cookie,
 * command forwarding and signed asset addresses. Without a valid session every answer (except `POST
 * /launch` and `/a/<token>`) is the same 404 page. Identity decides validity on every request.
 */
import { join } from 'node:path'
import type { IEditorBinding } from '@migaia/part-contract/commands'
import { AssetSigner, expiryOf } from './asset-url.ts'
import { CatalogLink, isForwardable, originAllowed, type ICatalogAnswer } from './forward.ts'
import { notFound } from './not-found.ts'
import { clearCookie, sessionOf, setCookie, slideHeaders } from './session.ts'
import {
  API_PREFIX,
  APP_PATH,
  ASSET_PREFIX,
  BUNDLE_FAILED,
  CatalogHeader,
  EndingCode,
  LAUNCH_PATH,
  pageHtml
} from './text.ts'

/** Server configuration. */
export type IEditorServerOptions = {
  /** Catalog service base URL. */
  readonly service: string
  /** This server's public origin (`Origin` of browser writes, base of signed addresses). */
  readonly editorOrigin: string
  /** App client credential of the editor app (memory only). */
  readonly appClient: string
}

/** Valid session of a request: its id and the `auth.me` answer. */
type ISession = {
  readonly id: string
  readonly binding: IEditorBinding
  readonly me: ICatalogAnswer
}

/** Response headers that never reach the browser. */
const HIDDEN_HEADER_PREFIX = 'part-'

/** Copy of a catalog answer for the browser without `Part-*` and cookie headers. */
function toBrowser(answer: ICatalogAnswer, extra: Readonly<Record<string, string>>): Response {
  /** Browser headers. */
  const headers = new Headers()
  for (const [name, value] of answer.response.headers)
    if (
      !name.startsWith(HIDDEN_HEADER_PREFIX) &&
      name !== 'set-cookie' &&
      name !== 'content-length'
    )
      headers.set(name, value)
  for (const [name, value] of Object.entries(extra)) headers.set(name, value)
  return new Response(answer.response.body, { status: answer.response.status, headers })
}

/** JSON response. */
function json(body: unknown, headers: Readonly<Record<string, string>> = {}): Response {
  return new Response(JSON.stringify(body), {
    headers: { 'content-type': 'application/json', ...headers }
  })
}

/** Serves the editor; see the module comment. */
export class EditorServer {
  /** Options. */
  readonly #options: IEditorServerOptions
  /** Catalog calls. */
  readonly #catalog: CatalogLink
  /** Asset address signer. */
  readonly #signer: AssetSigner
  /** Built page module. */
  #bundle: Blob | undefined
  /** Running server. */
  #server: ReturnType<typeof Bun.serve> | undefined

  /** Holds the options; nothing starts until `start`. */
  constructor(options: IEditorServerOptions) {
    this.#options = options
    this.#catalog = new CatalogLink(options.service, options.appClient)
    this.#signer = new AssetSigner(options.appClient)
  }

  /** Builds the page bundle from `src/client/main.tsx` and listens; returns the page URL. */
  async start(port: number): Promise<string> {
    /** Bundler result. */
    const result = await Bun.build({
      entrypoints: [join(import.meta.dir, 'client', 'main.tsx')],
      target: 'browser',
      format: 'esm',
      define: { 'process.env.NODE_ENV': '"production"' }
    })
    if (!result.success) throw new AggregateError(result.logs, BUNDLE_FAILED)
    this.#bundle = result.outputs[0]
    this.#server = Bun.serve({
      hostname: '127.0.0.1',
      port,
      fetch: (request, server) => this.#respond(request, server.requestIP(request)?.address ?? '')
    })
    return `http://127.0.0.1:${this.#server.port}/`
  }

  /** Stops listening. */
  async stop(): Promise<void> {
    await this.#server?.stop(true)
  }

  /** Routes one request. */
  async #respond(request: Request, address: string): Promise<Response> {
    /** Request path. */
    const path = new URL(request.url).pathname
    if (path === LAUNCH_PATH && request.method === 'POST') return this.#launch(request, address)
    if (path.startsWith(ASSET_PREFIX) && request.method === 'GET')
      return this.#asset(path.slice(ASSET_PREFIX.length))
    /** Session, when valid. */
    const session = await this.#session(request, address)
    if (session instanceof Response) return session
    if (path === '/' && request.method === 'GET') return this.#page(session)
    if (path === APP_PATH && request.method === 'GET')
      return new Response(this.#bundle, {
        headers: {
          'content-type': 'text/javascript',
          ...slideHeaders(session.id, session.me.response)
        }
      })
    if (!path.startsWith(`${API_PREFIX}/`)) return notFound()
    return this.#api(request, path.slice(API_PREFIX.length), session, address)
  }

  /**
   * The request's session, confirmed by `auth.me`; otherwise the 404 page (clearing the cookie only
   * when identity said the session ended, never when the catalog gave no coded answer).
   */
  async #session(request: Request, address: string): Promise<ISession | Response> {
    /** Cookie value. */
    const id = sessionOf(request)
    if (id === undefined) return notFound()
    /** Identity answer. */
    let me: ICatalogAnswer
    try {
      me = await this.#catalog.command('auth.me', {}, id, address)
    } catch {
      return notFound()
    }
    if (me.ended || me.code === EndingCode.scopeNotFound)
      return notFound({ 'set-cookie': clearCookie() })
    /** Editor binding of the session. */
    const binding = (me.body as { output?: { editor?: IEditorBinding } } | undefined)?.output
      ?.editor
    if (me.response.status !== 200 || binding === undefined) return notFound()
    return { id, binding, me }
  }

  /** Page shell; the page reads scope and access from `{api}/session`. */
  #page(session: ISession): Response {
    return new Response(pageHtml({ api: API_PREFIX }), {
      headers: {
        'content-type': 'text/html; charset=utf-8',
        ...slideHeaders(session.id, session.me.response)
      }
    })
  }

  /** `{api}` routes: session information, asset addresses, then the forwarding whitelist. */
  async #api(
    request: Request,
    path: string,
    session: ISession,
    address: string
  ): Promise<Response> {
    if (request.method !== 'GET' && !originAllowed(request, this.#options.editorOrigin))
      return notFound()
    if (path === '/session' && request.method === 'GET') return this.#sessionInfo(session)
    if (path === '/asset-urls' && request.method === 'POST')
      return this.#assetUrls(request, session, address)
    if (!isForwardable(request.method, path)) return notFound()
    /** Catalog answer. */
    const answer = await this.#catalog.forward(request, path, session.id, address)
    if (answer.ended) return notFound({ 'set-cookie': clearCookie() })
    return toBrowser(answer, slideHeaders(session.id, answer.response))
  }

  /** `{api}/session`: `{ user, editor }`, never a credential. */
  #sessionInfo(session: ISession): Response {
    /** `auth.me` output. */
    const output = (session.me.body as { output: { user: { id: string; displayName?: string } } })
      .output
    return json({
      user: { id: output.user.id, displayName: output.user.displayName },
      editor: session.binding
    })
  }

  /** `POST {api}/asset-urls`: signed absolute addresses for `{ hashes }`, and the earliest expiry. */
  async #assetUrls(request: Request, session: ISession, address: string): Promise<Response> {
    /** Requested hashes. */
    const hashes = ((await request.json().catch(() => ({}))) as { hashes?: unknown }).hashes
    if (!Array.isArray(hashes) || !hashes.every((hash) => typeof hash === 'string'))
      return notFound()
    /** Preview address of the project. */
    const preview = await this.#catalog.workspaceCommand(
      session.binding,
      'preview.url',
      { project: session.binding.project },
      session.id,
      address
    )
    /** Preview origin. */
    const url = (preview.body as { output?: { url?: string | null } } | undefined)?.output?.url
    if (typeof url !== 'string') return toBrowser(preview, {})
    /** Expiry. */
    const expiresAt = expiryOf(Date.now())
    /** Addresses by hash. */
    const urls: Record<string, string> = {}
    for (const hash of hashes as string[])
      urls[hash] = `${this.#options.editorOrigin}${ASSET_PREFIX}${await this.#signer.issue({
        tenant: session.binding.tenant,
        workspace: session.binding.workspace,
        project: session.binding.project,
        hash,
        session: session.id,
        origin: new URL(url).origin,
        expiresAt
      })}`
    return json({ urls, expiresAt: new Date(expiresAt).toISOString() })
  }

  /** `GET /a/<token>`: the asset bytes for the preview origin, or the 404 page. */
  async #asset(token: string): Promise<Response> {
    /** Claim. */
    const claim = await this.#signer.open(token, Date.now())
    if (claim === undefined) return notFound()
    /** Catalog path built from the claim only. */
    const path = `/t/${encodeURIComponent(claim.tenant)}/w/${encodeURIComponent(claim.workspace)}/p/${encodeURIComponent(claim.project)}/assets/${encodeURIComponent(claim.hash)}`
    /** Bytes. */
    const response = await this.#catalog.asset(path, claim.session).catch(() => undefined)
    if (response === undefined || !response.ok) return notFound()
    return new Response(response.body, {
      headers: {
        'content-type': response.headers.get('content-type') ?? 'application/octet-stream',
        'x-content-type-options': 'nosniff',
        'cache-control': 'private, max-age=3600',
        'access-control-allow-origin': claim.origin
      }
    })
  }

  /** `POST /launch`: redeems `{ ticket }`, sets the cookie and returns the editor address. */
  async #launch(request: Request, address: string): Promise<Response> {
    if (!originAllowed(request, this.#options.editorOrigin)) return notFound()
    /** Ticket. */
    const ticket = ((await request.json().catch(() => ({}))) as { ticket?: unknown }).ticket
    if (typeof ticket !== 'string' || ticket === '') return notFound()
    /** Redemption. */
    const answer = await this.#catalog.redeem(ticket, address).catch(() => undefined)
    /** Session id and lifetime. */
    const id = answer?.response.headers.get(CatalogHeader.sessionSet)
    const maxAge = answer?.response.headers.get(CatalogHeader.sessionMaxAge)
    /** Redeemed scope. */
    const scope = (answer?.body as { output?: IEditorBinding } | undefined)?.output
    if (
      answer?.response.status !== 200 ||
      typeof id !== 'string' ||
      typeof maxAge !== 'string' ||
      scope === undefined
    )
      return notFound()
    return json(
      {
        url: `/#/t/${encodeURIComponent(scope.tenant)}/w/${encodeURIComponent(scope.workspace)}/p/${encodeURIComponent(scope.project)}/e`
      },
      { 'set-cookie': setCookie(id, maxAge) }
    )
  }
}
