/**
 * The 5174 editor server: static page and bundle, entry ticket redemption, the session cookie,
 * command forwarding and signed asset addresses. Without a valid session every answer (except `POST
 * /launch` and `/a/<token>`) is the same 404 page. Identity decides validity on every request.
 */
import { readFileSync, watch, type FSWatcher } from 'node:fs'
import { createRequire } from 'node:module'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import type { IEditorBinding } from '@migaia/part-contract/commands'
import { compileProjectTailwindCss } from '@migaia/part-host'
import { AssetSigner, expiryOf } from './asset-url.ts'
import { CatalogWorkspaceManager } from './catalog-workspace.ts'
import { generateStudioMetadata } from './codegen-studio.ts'
import { CatalogLink, isForwardable, originAllowed, type ICatalogAnswer } from './forward.ts'
import { notFound } from './not-found.ts'
import { clearCookie, sessionOf, setCookie, slideHeaders } from './session.ts'
import {
  API_PREFIX,
  APP_PATH,
  ASSET_PREFIX,
  BUNDLE_FAILED,
  CSS_PATH,
  CatalogHeader,
  EndingCode,
  LAUNCH_HTML,
  LAUNCH_PATH,
  PREVIEW_PREFIX,
  PREVIEW_UNAVAILABLE_HTML,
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
  /** Optional Vite codegen dev-server URL proxied for `/__part/*` and live preview. */
  readonly devServer?: string
  /** Watch editor metadata/client sources and rebuild bundle + CSS on change (`--dev`). */
  readonly dev?: boolean
}

/** Valid session of a request: its id and the `auth.me` answer. */
type ISession = {
  readonly id: string
  readonly binding: IEditorBinding
  readonly me: ICatalogAnswer
}

/** Directory containing this server module (`import.meta.dir` is undefined under Vitest). */
const SERVER_DIR = dirname(fileURLToPath(import.meta.url))

/** Request headers forwarded when proxying to the project's Vite dev server. */
const PROXY_REQUEST_HEADERS = [
  'accept',
  'content-type',
  'if-none-match',
  'if-modified-since'
] as const

/** Response headers stripped when relaying a dev-server response to the browser. */
const STRIPPED_PROXY_RESPONSE_HEADERS = new Set([
  'content-length',
  'transfer-encoding',
  'content-encoding',
  'set-cookie'
])

/** Response headers that never reach the browser. */
const HIDDEN_HEADER_PREFIX = 'part-'

/** Rewrites root `'/'` preview URLs in `/__part/projects` and `/__part/state` to `PREVIEW_PREFIX`. */
function rewritePreviewUrls(payload: unknown, devOrigin?: string): unknown {
  if (payload === null || typeof payload !== 'object' || Array.isArray(payload)) return payload
  const isDevRoot = (val: unknown): boolean =>
    val === '/' || (devOrigin !== undefined && (val === devOrigin || val === `${devOrigin}/`))
  /** Mutable shallow clone of the JSON object. */
  const copy = { ...(payload as Record<string, unknown>) }
  if (isDevRoot(copy.previewUrl)) copy.previewUrl = `${PREVIEW_PREFIX}/`
  if (Array.isArray(copy.projects)) {
    /** Rewritten project summaries list. */
    const nextProjects: unknown[] = []
    for (const item of copy.projects) {
      if (item !== null && typeof item === 'object' && !Array.isArray(item)) {
        const entry = item as Record<string, unknown>
        nextProjects.push(
          isDevRoot(entry.previewUrl) ? { ...entry, previewUrl: `${PREVIEW_PREFIX}/` } : entry
        )
      } else {
        nextProjects.push(item)
      }
    }
    copy.projects = nextProjects
  }
  return copy
}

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
  /** Normalized optional Vite codegen dev-server origin. */
  readonly #devServer: string | undefined
  /** Server-mode catalog workspace materializer & live preview bundler (when no `--dev-server`). */
  readonly #workspaces: CatalogWorkspaceManager
  /** Built page module. */
  #bundle: Blob | undefined
  /** Compiled Tailwind v4 + shadcn theme stylesheet served at `/app.css`. */
  #stylesheet = ''
  /** Active `--dev` filesystem watchers. */
  readonly #watchers: FSWatcher[] = []
  /** Debounce timer for `--dev` rebuilds. */
  #rebuildTimer: ReturnType<typeof setTimeout> | undefined
  /** Running server. */
  #server: ReturnType<typeof Bun.serve> | undefined
  /** Per-session local dev-server overrides (`mode=local`) keyed by session id. */
  readonly #localBindings = new Map<
    string,
    { readonly devOrigin: string; readonly folderPath?: string }
  >()

  /** Holds the options; nothing starts until `start`. */
  constructor(options: IEditorServerOptions) {
    this.#options = options
    this.#catalog = new CatalogLink(options.service, options.appClient)
    this.#signer = new AssetSigner(options.appClient)
    this.#devServer = options.devServer?.replace(/\/$/, '')
    this.#workspaces = new CatalogWorkspaceManager(this.#catalog, dirname(SERVER_DIR))
  }

  /** Rebuilds the editor JS bundle and Tailwind v4 CSS stylesheet. */
  async #buildClientAssets(): Promise<void> {
    /** Bundler result. */
    const result = await Bun.build({
      entrypoints: [join(SERVER_DIR, 'client', 'main.tsx')],
      target: 'browser',
      format: 'esm',
      define: { 'process.env.NODE_ENV': this.#options.dev ? '"development"' : '"production"' }
    })
    if (!result.success) throw new AggregateError(result.logs, BUNDLE_FAILED)
    this.#bundle = result.outputs[0]
    const editorDir = dirname(SERVER_DIR)
    const localReq = createRequire(join(editorDir, 'package.json'))
    const shadcnPkg = localReq.resolve('@migaia/part-plugin-shadcn/package.json')
    const shadcnRoot = dirname(shadcnPkg)
    const studioRoot = dirname(localReq.resolve('@migaia/part-plugin-studio/package.json'))
    const themeCssPath = join(shadcnRoot, 'src', 'theme.css')
    this.#stylesheet = await compileProjectTailwindCss({
      roots: [
        join(editorDir, 'metadata'),
        join(studioRoot, 'src', 'parts'),
        join(shadcnRoot, 'src', 'ui'),
        join(shadcnRoot, 'src', 'parts'),
        join(shadcnRoot, 'src', 'tianshu')
      ],
      baseCss: readFileSync(themeCssPath, 'utf8'),
      baseDir: dirname(themeCssPath),
      resolveFrom: shadcnPkg
    })
  }

  /** Starts debounced `--dev` file watchers over editor metadata and client sources. */
  #startDevWatchers(): void {
    const editorRoot = dirname(SERVER_DIR)
    const dirs = [join(editorRoot, 'metadata'), join(SERVER_DIR, 'client')]
    for (const dir of dirs) {
      try {
        const w = watch(dir, { recursive: true }, () => {
          if (this.#rebuildTimer !== undefined) clearTimeout(this.#rebuildTimer)
          this.#rebuildTimer = setTimeout(() => {
            this.#rebuildTimer = undefined
            void generateStudioMetadata()
              .then(() => this.#buildClientAssets())
              .catch(() => undefined)
          }, 150)
        })
        this.#watchers.push(w)
      } catch {
        // Ignore watch errors on unsupported filesystems.
      }
    }
  }

  /** Builds the page bundle from `src/client/main.tsx` and listens; returns the page URL. */
  async start(port: number): Promise<string> {
    await this.#buildClientAssets()
    if (this.#options.dev) this.#startDevWatchers()
    this.#server = Bun.serve({
      hostname: '127.0.0.1',
      port,
      fetch: (request, server) => this.#respond(request, server.requestIP(request)?.address ?? '')
    })
    return `http://127.0.0.1:${this.#server.port}/`
  }

  /** Stops listening and disposes materialized workspaces and `--dev` watchers. */
  async stop(): Promise<void> {
    if (this.#rebuildTimer !== undefined) {
      clearTimeout(this.#rebuildTimer)
      this.#rebuildTimer = undefined
    }
    for (const w of this.#watchers) w.close()
    this.#watchers.length = 0
    this.#workspaces.dispose()
    await this.#server?.stop(true)
  }

  /** Routes one request. */
  async #respond(request: Request, address: string): Promise<Response> {
    /** Parsed request URL. */
    const url = new URL(request.url)
    /** Request path. */
    const path = url.pathname
    if (path === LAUNCH_PATH && request.method === 'GET') {
      return new Response(LAUNCH_HTML, {
        status: 200,
        headers: { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' }
      })
    }
    if (path === LAUNCH_PATH && request.method === 'POST') return this.#launch(request, address)
    if (path.startsWith(ASSET_PREFIX) && request.method === 'GET')
      return this.#asset(path.slice(ASSET_PREFIX.length))
    /** Session, when valid. */
    const session = await this.#session(request, address)
    if (session instanceof Response) return session
    if (
      request.method === 'GET' &&
      (path === '/' || (path.startsWith('/t/') && path.endsWith('/e')))
    )
      return this.#page(session)
    if (path === APP_PATH && request.method === 'GET')
      return new Response(this.#bundle, {
        headers: {
          'content-type': 'text/javascript',
          ...slideHeaders(session.id, session.me.response)
        }
      })
    if (path === CSS_PATH && request.method === 'GET')
      return new Response(this.#stylesheet, {
        headers: {
          'content-type': 'text/css; charset=utf-8',
          ...slideHeaders(session.id, session.me.response)
        }
      })
    if (path.startsWith(`${API_PREFIX}/`))
      return this.#api(request, path.slice(API_PREFIX.length), session, address)
    /** Static operator `--dev-server` upstream (never per-session Local mode). */
    if (this.#devServer !== undefined) {
      return this.#proxyOperatorDevServer(request, url, this.#devServer)
    }
    if (path.startsWith('/__part/')) {
      if (
        request.method !== 'GET' &&
        request.method !== 'HEAD' &&
        !originAllowed(request, this.#options.editorOrigin)
      )
        return notFound()
      return this.#workspaces.handlePartRequest(request, url, session.binding, session.id, address)
    }
    if (
      (path === PREVIEW_PREFIX || path.startsWith(`${PREVIEW_PREFIX}/`)) &&
      request.method === 'GET'
    ) {
      const livePreview = await this.#workspaces.handlePreview(
        url,
        session.binding,
        session.id,
        address
      )
      if (livePreview !== null) return livePreview
      return this.#proxyCatalogPreview(url, session, address)
    }
    return notFound()
  }

  /** Proxies authenticated operator `--dev-server` requests to the configured Vite server. */
  async #proxyOperatorDevServer(request: Request, url: URL, devOrigin: string): Promise<Response> {
    if (
      request.method !== 'GET' &&
      request.method !== 'HEAD' &&
      !originAllowed(request, this.#options.editorOrigin)
    )
      return notFound()
    /** Upstream path on the Vite dev server (`/__preview/` maps to `/`). */
    const upstreamPath =
      url.pathname === PREVIEW_PREFIX || url.pathname === `${PREVIEW_PREFIX}/`
        ? '/'
        : url.pathname.startsWith(`${PREVIEW_PREFIX}/`)
          ? url.pathname.slice(PREVIEW_PREFIX.length)
          : url.pathname
    /** Filtered headers forwarded to the upstream Vite server. */
    const forwardHeaders = new Headers()
    for (const name of PROXY_REQUEST_HEADERS) {
      const value = request.headers.get(name)
      if (value !== null) forwardHeaders.set(name, value)
    }
    /** Upstream Vite HTTP response. */
    const upstream = await fetch(`${devOrigin}${upstreamPath}${url.search}`, {
      method: request.method,
      headers: forwardHeaders,
      ...(request.method === 'GET' || request.method === 'HEAD'
        ? {}
        : { body: await request.arrayBuffer() })
    }).catch(() => undefined)
    if (upstream === undefined) return notFound()
    if (
      request.method === 'GET' &&
      upstream.ok &&
      (url.pathname === '/__part/projects' || url.pathname === '/__part/state')
    ) {
      const body = await upstream.json().catch(() => undefined)
      if (body !== undefined) return json(rewritePreviewUrls(body, devOrigin))
    }
    /** Filtered response headers returned to the browser. */
    const responseHeaders = new Headers()
    for (const [name, value] of upstream.headers) {
      if (!STRIPPED_PROXY_RESPONSE_HEADERS.has(name.toLowerCase())) responseHeaders.set(name, value)
    }
    return new Response(upstream.body, { status: upstream.status, headers: responseHeaders })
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
    if (path === '/session' && request.method === 'GET') return this.#sessionInfo(session, address)
    if (path === '/logout' && request.method === 'POST') {
      return new Response(JSON.stringify({ ok: true }), {
        status: 200,
        headers: { 'content-type': 'application/json', 'set-cookie': clearCookie() }
      })
    }
    if (path === '/publish' && request.method === 'POST')
      return this.#publish(request, session, address)
    if (path === '/asset-urls' && request.method === 'POST')
      return this.#assetUrls(request, session, address)
    if (!isForwardable(request.method, path)) return notFound()
    /** Catalog answer. */
    const answer = await this.#catalog.forward(request, path, session.id, address)
    if (answer.ended) return notFound({ 'set-cookie': clearCookie() })
    return toBrowser(answer, slideHeaders(session.id, answer.response))
  }

  /**
   * Resolves the project's catalog `preview.url` (trying `dev` env first) without ever returning
   * self.
   */
  async #resolveCatalogPreviewUrl(session: ISession, address: string): Promise<string | null> {
    /** Candidate `preview.url` inputs: explicit `dev` env, then catalog default. */
    const attempts = [
      { project: session.binding.project, env: 'dev' },
      { project: session.binding.project }
    ]
    for (const input of attempts) {
      const preview = await this.#catalog
        .workspaceCommand(session.binding, 'preview.url', input, session.id, address)
        .catch(() => undefined)
      const url = (preview?.body as { output?: { url?: string | null } } | undefined)?.output?.url
      if (typeof url === 'string' && url.length > 0 && !this.#isSelfEditorUrl(url)) return url
    }
    return null
  }

  /**
   * True when `candidate` resolves to this editor server's own root shell (prevents iframe
   * recursion).
   */
  #isSelfEditorUrl(candidate: string): boolean {
    try {
      const parsed = new URL(candidate, this.#options.editorOrigin)
      return parsed.origin === new URL(this.#options.editorOrigin).origin && parsed.pathname === '/'
    } catch {
      return true
    }
  }

  /** Proxies `/__preview/*` to the catalog-hosted project preview when no `--dev-server` is set. */
  async #proxyCatalogPreview(url: URL, session: ISession, address: string): Promise<Response> {
    /** Upstream preview URL configured for the project in the catalog. */
    const base = await this.#resolveCatalogPreviewUrl(session, address)
    if (base === null) {
      return new Response(PREVIEW_UNAVAILABLE_HTML, {
        status: 200,
        headers: { 'content-type': 'text/html; charset=utf-8' }
      })
    }
    /** Sub-path below `/__preview`. */
    const suffix =
      url.pathname === PREVIEW_PREFIX || url.pathname === `${PREVIEW_PREFIX}/`
        ? ''
        : url.pathname.slice(PREVIEW_PREFIX.length)
    /** Resolved upstream target URL. */
    const target = `${base.replace(/\/$/, '')}${suffix}${url.search}`
    const upstream = await fetch(target).catch(() => undefined)
    if (upstream === undefined) {
      return new Response(PREVIEW_UNAVAILABLE_HTML, {
        status: 200,
        headers: { 'content-type': 'text/html; charset=utf-8' }
      })
    }
    /** Filtered response headers returned to the browser. */
    const responseHeaders = new Headers()
    for (const [name, value] of upstream.headers) {
      if (!STRIPPED_PROXY_RESPONSE_HEADERS.has(name.toLowerCase())) responseHeaders.set(name, value)
    }
    return new Response(upstream.body, { status: upstream.status, headers: responseHeaders })
  }

  /**
   * `{api}/session`: `{ user, editor, previewUrl, mode, localDevOrigin, folderPath }`, never a
   * credential.
   */
  async #sessionInfo(session: ISession, address: string): Promise<Response> {
    /** `auth.me` output. */
    const output = (session.me.body as { output: { user: { id: string; displayName?: string } } })
      .output
    /** Per-session local mode binding, when launched with `mode=local`. */
    const localBinding = this.#localBindings.get(session.id)
    /**
     * Resolved project preview URL: direct `<localDevOrigin>/` in Local mode (browser talks
     * directly to the user's local dev server with zero server-side proxy), `/__preview/` when
     * operator `--dev-server` is set, else catalog `preview.url`.
     */
    const previewUrl =
      localBinding !== undefined
        ? `${localBinding.devOrigin}/`
        : this.#devServer !== undefined
          ? `${PREVIEW_PREFIX}/`
          : await this.#resolveCatalogPreviewUrl(session, address)
    const userRecord = output.user as {
      readonly id?: string
      readonly displayName?: string
      readonly name?: string
      readonly email?: string
    }
    const resolvedName = userRecord.displayName || userRecord.name || ''
    return json({
      user: {
        id: userRecord.id,
        name: resolvedName,
        displayName: resolvedName,
        email: userRecord.email ?? ''
      },
      editor: session.binding,
      previewUrl,
      mode: localBinding !== undefined ? 'local' : 'cloud',
      localDevOrigin: localBinding?.devOrigin ?? null,
      folderPath: localBinding?.folderPath ?? null
    })
  }

  /** `POST {api}/publish`: triggers an authenticated `build.enqueue` for the active project. */
  async #publish(request: Request, session: ISession, address: string): Promise<Response> {
    const raw = ((await request.json().catch(() => ({}))) as { readonly env?: unknown }) ?? {}
    const env = raw.env === 'prod' || raw.env === 'dev' ? raw.env : 'staging'
    const answer = await this.#catalog.workspaceCommand(
      session.binding,
      'build.enqueue',
      { project: session.binding.project, env },
      session.id,
      address
    )
    if (answer.ended) return notFound({ 'set-cookie': clearCookie() })
    return toBrowser(answer, slideHeaders(session.id, answer.response))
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

  /** `POST /launch`: redeems `{ ticket }`, binds optional per-project local mode, sets cookie. */
  async #launch(request: Request, address: string): Promise<Response> {
    if (!originAllowed(request, this.#options.editorOrigin)) return notFound()
    const url = new URL(request.url)
    const body = (await request.json().catch(() => ({}))) as {
      readonly ticket?: unknown
      readonly mode?: unknown
      readonly devOrigin?: unknown
      readonly folderPath?: unknown
      readonly lang?: unknown
    }
    /** Ticket. */
    const ticket = body.ticket
    if (typeof ticket !== 'string' || ticket === '') return notFound()
    const rawLang = typeof body.lang === 'string' ? body.lang : (url.searchParams.get('lang') ?? '')
    const langQuery = rawLang === 'zh' || rawLang === 'en' ? `?lang=${rawLang}` : ''
    const mode =
      typeof body.mode === 'string' ? body.mode : (url.searchParams.get('mode') ?? 'cloud')
    const rawDevOrigin =
      typeof body.devOrigin === 'string'
        ? body.devOrigin
        : (url.searchParams.get('devOrigin') ?? '')
    const folderPath =
      typeof body.folderPath === 'string'
        ? body.folderPath
        : (url.searchParams.get('folderPath') ?? undefined)
    /** Validated loopback dev origin when launching in `mode=local`. */
    let validatedLocalOrigin: string | undefined
    if (mode === 'local') {
      try {
        const parsed = new URL(rawDevOrigin)
        const isLoopback =
          (parsed.protocol === 'http:' || parsed.protocol === 'https:') &&
          (parsed.hostname === '127.0.0.1' ||
            parsed.hostname === 'localhost' ||
            parsed.hostname === '[::1]')
        if (!isLoopback) {
          return Response.json({ error: 'Local devOrigin must be loopback' }, { status: 400 })
        }
        validatedLocalOrigin = parsed.origin
      } catch {
        return Response.json({ error: 'Invalid local devOrigin URL' }, { status: 400 })
      }
    }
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
    if (validatedLocalOrigin !== undefined) {
      this.#localBindings.set(id, {
        devOrigin: validatedLocalOrigin,
        ...(folderPath ? { folderPath } : {})
      })
    } else {
      this.#localBindings.delete(id)
    }
    return json(
      {
        url: `/t/${encodeURIComponent(scope.tenant)}/w/${encodeURIComponent(scope.workspace)}/p/${encodeURIComponent(scope.project)}/e${langQuery}`,
        mode: validatedLocalOrigin !== undefined ? 'local' : 'cloud'
      },
      { 'set-cookie': setCookie(id, maxAge) }
    )
  }
}
