/**
 * The 5174 editor server: static page and bundle, entry ticket redemption, the session cookie,
 * command forwarding and signed asset addresses. Without a valid session every answer (except `POST
 * /launch` and `/a/<token>`) is the same 404 page. Identity decides validity on every request.
 */
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  realpathSync,
  rmSync,
  symlinkSync,
  writeFileSync
} from 'node:fs'
import { createRequire } from 'node:module'
import { tmpdir } from 'node:os'
import { dirname, join, relative, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import type { Server, ServerWebSocket } from 'bun'
import { TS_BROWSER_RESPONSE_HEADERS, TsHeader } from '@migaia/part-contract'
import type { IEditorBinding } from '@migaia/part-contract/commands'
import { buildAppClientBundle, editorTarget, normalizeUiLocale } from '@migaia/part-host'
import {
  startProjectViteDevServer,
  type IRunningProjectViteDevServer
} from '@migaia/part-host/vite'
import { reactTarget } from '@migaia/part-plugin-react'
import { AssetSigner, expiryOf } from './asset-url.ts'
import { CatalogWorkspaceManager } from './catalog-workspace.ts'
import { CatalogLink, isForwardable, originAllowed, type ICatalogAnswer } from './forward.ts'
import { notFound } from './not-found.ts'
import { previewUnavailable } from './preview-fallback.ts'
import { clearCookie, sessionOf, setCookie, slideHeaders } from './session.ts'
import {
  API_PREFIX,
  APP_PATH,
  ASSET_PREFIX,
  CSS_PATH,
  CatalogHeader,
  EDITOR_DEV_HMR_WS_PATH,
  EndingCode,
  isEditorPagePath,
  namesOtherProject,
  OTHER_PROJECT_TEXT,
  projectEditorPath,
  LAUNCH_HTML,
  LAUNCH_PATH,
  LOCALE_STORAGE_KEY,
  OPENING_EDITOR_TEXT,
  PREVIEW_PREFIX,
  ServerText,
  devPageHtml,
  pageHtml
} from './text.ts'

/** Diagnostic report emitted whenever `EditorServer` catches an internal or upstream error. */
export type IEditorServerErrorReport = {
  /** Logical operation name where the failure occurred (e.g. `'logout'`, `'session.authMe'`). */
  readonly operation: string
  /** Canonical formatted error summary. */
  readonly message: string
  /** Original caught error preserved verbatim on `cause`. */
  readonly cause: unknown
}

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
  /** Serve the self-hosted editor UI through the shared Vite HMR dev server (`--dev`). */
  readonly dev?: boolean
  /** Optional cap on concurrent Vite preview workspaces kept open (LRU evicted). */
  readonly maxPreviewSlots?: number
  /** Optional idle timeout (ms) before unused Vite preview workspaces are closed. */
  readonly previewIdleMs?: number
  /** Optional sink receiving caught server/upstream errors with their original `cause`. */
  readonly onError?: (report: IEditorServerErrorReport) => void
}

/** Per-connection metadata attached to proxied Vite HMR WebSocket upgrades. */
type IHmrWsData = {
  readonly upstreamUrl: string
  readonly protocol?: string
  bridge?: ViteHmrWsBridge
}

/** Bidirectional WebSocket relay forwarding browser HMR frames to a loopback Vite dev server. */
class ViteHmrWsBridge {
  /** Browser-facing WebSocket owned by `Bun.serve`. */
  readonly #client: ServerWebSocket<IHmrWsData>
  /** Loopback upstream WebSocket connected to the slot's Vite server. */
  readonly #upstream: WebSocket
  /** Client frames queued while `#upstream` is still connecting. */
  readonly #pending: (string | Uint8Array<ArrayBuffer>)[] = []
  /** True once either side closed the bridge. */
  #closed = false

  /** Opens the upstream Vite HMR WebSocket and wires event forwarding. */
  constructor(client: ServerWebSocket<IHmrWsData>, upstreamUrl: string, protocol?: string) {
    this.#client = client
    this.#upstream =
      protocol !== undefined ? new WebSocket(upstreamUrl, [protocol]) : new WebSocket(upstreamUrl)
    this.#upstream.addEventListener('open', () => this.#onUpstreamOpen())
    this.#upstream.addEventListener('message', (event) => this.#onUpstreamMessage(event))
    this.#upstream.addEventListener('close', () => this.#onUpstreamClose())
    this.#upstream.addEventListener('error', () => this.#onUpstreamClose())
  }

  /** Flushes queued browser frames once the upstream Vite WebSocket opens. */
  #onUpstreamOpen(): void {
    if (this.#closed) {
      this.#upstream.close()
      return
    }
    for (const frame of this.#pending.splice(0)) {
      this.#upstream.send(frame)
    }
  }

  /** Relays one HMR frame from Vite back to the browser iframe. */
  #onUpstreamMessage(event: MessageEvent): void {
    if (this.#closed) return
    if (typeof event.data === 'string') {
      this.#client.send(event.data)
    } else if (event.data instanceof ArrayBuffer) {
      this.#client.send(new Uint8Array(event.data))
    }
  }

  /** Closes the browser socket when the upstream Vite socket ends or errors. */
  #onUpstreamClose(): void {
    if (this.#closed) return
    this.#closed = true
    this.#pending.length = 0
    this.#client.close()
  }

  /** Forwards one frame from the browser iframe to Vite (buffering while connecting). */
  sendFromClient(message: string | Buffer): void {
    if (this.#closed) return
    /** Normalized payload accepted by `WebSocket.send`. */
    const frame: string | Uint8Array<ArrayBuffer> =
      typeof message === 'string' ? message : new Uint8Array(message)
    if (this.#upstream.readyState === WebSocket.OPEN) {
      this.#upstream.send(frame)
    } else if (this.#upstream.readyState === WebSocket.CONNECTING) {
      this.#pending.push(frame)
    }
  }

  /** Closes the upstream Vite socket when the browser iframe disconnects. */
  close(): void {
    if (this.#closed) return
    this.#closed = true
    this.#pending.length = 0
    if (
      this.#upstream.readyState === WebSocket.OPEN ||
      this.#upstream.readyState === WebSocket.CONNECTING
    ) {
      this.#upstream.close()
    }
  }
}

/** Valid session of a request: its id and the `auth.me` answer. */
type ISession = {
  readonly id: string
  readonly binding: IEditorBinding
  readonly me: ICatalogAnswer
}

/** Directory containing this server module (`import.meta.dir` is undefined under Vitest). */
const SERVER_DIR = dirname(fileURLToPath(import.meta.url))

/**
 * Request headers forwarded when proxying to the project's Vite dev server. `referer` tells the
 * host that Vite's HMR client is fetching a hot update, which gets the version it was sent for.
 */
const PROXY_REQUEST_HEADERS = [
  'accept',
  'content-type',
  'if-none-match',
  'if-modified-since',
  'referer'
] as const

/** Response headers stripped when relaying a dev-server response to the browser. */
const STRIPPED_PROXY_RESPONSE_HEADERS = new Set([
  'content-length',
  'transfer-encoding',
  'content-encoding',
  'set-cookie'
])

/**
 * Service response headers that never reach the browser: every `TS-` header except the ones a
 * frontend reads (failure code, fallback message, request id). The session token is among the
 * hidden.
 */
const HIDDEN_HEADERS: ReadonlySet<string> = new Set(
  Object.values(TsHeader).filter((name) => !TS_BROWSER_RESPONSE_HEADERS.includes(name))
)

/** Canonical `<org>/<project>` identifier declared in `apps/part-editor/metadata/part.project.json`. */
const STUDIO_PROJECT_ID = 'platform/studio'

/** Path prefixes served exclusively by the loopback Vite dev server in `--dev` mode. */
const DEV_ASSET_PREFIXES = [
  '/@vite/',
  '/@react-refresh',
  '/@fs/',
  '/@id/',
  '/node_modules/',
  '/_editor_dev_entry.tsx',
  '/_editor_dev.css',
  '/.editor-dev-gen/',
  '/projects/',
  '/__vite_ping'
] as const

/** Returns true when `path` is a Vite module/asset path that belongs to the `--dev` UI host. */
function isEditorDevAssetPath(path: string): boolean {
  for (const prefix of DEV_ASSET_PREFIXES) {
    if (path === prefix || path.startsWith(prefix)) return true
  }
  return false
}

/** Converts a platform path into a POSIX specifier for generated CSS and TSX entry files. */
function toPosixPath(filePath: string): string {
  return filePath.replaceAll('\\', '/')
}

/** Converts a relative path into a leading-dot ES module import specifier (`./...` or `../...`). */
function toRelativeSpecifier(fromDir: string, targetPath: string): string {
  /** POSIX-normalized relative path between `fromDir` and `targetPath`. */
  const rel = toPosixPath(relative(fromDir, targetPath))
  // A hidden folder such as `.editor-dev-gen` also starts with a dot but is not relative.
  return rel.startsWith('./') || rel.startsWith('../') ? rel : `./${rel}`
}

/** Builds the Tailwind v4 CSS entry importing shadcn tokens and scanning studio + metadata roots. */
function buildDevCssEntry(studioPartsDir: string, metadataDir: string): string {
  return [
    `@import '@migaia/part-plugin-shadcn/theme.css';`,
    `@source ${JSON.stringify(toPosixPath(studioPartsDir))};`,
    `@source ${JSON.stringify(toPosixPath(metadataDir))};`,
    ''
  ].join('\n')
}

/** Builds the Vite dev client entry mounting the live-generated self-hosted studio `<App />`. */
function buildDevClientEntry(
  appImport: string,
  wiringImport: string,
  editorPathImport: string
): string {
  return [
    `import './_editor_dev.css'`,
    `import { createRoot } from 'react-dom/client'`,
    `import { detectLocalePreference } from '@migaia/part-plugin-dom'`,
    `import { App } from ${JSON.stringify(appImport)}`,
    `import { i18n } from ${JSON.stringify(wiringImport)}`,
    `import { editorBasepath } from ${JSON.stringify(editorPathImport)}`,
    '',
    `const LOCALE_KEY = ${JSON.stringify(LOCALE_STORAGE_KEY)}`,
    `const OPENING_TEXT = ${JSON.stringify(OPENING_EDITOR_TEXT)} as const`,
    '',
    `const initialLocale = detectLocalePreference({`,
    `  supported: ['en', 'zh'] as const,`,
    `  defaultLocale: 'en',`,
    `  queryParam: 'lang',`,
    `  storageKeys: [LOCALE_KEY, 'tianshu:locale']`,
    `})`,
    `i18n.setLocale(initialLocale)`,
    '',
    `const container = document.getElementById('app')`,
    `if (container !== null) {`,
    `  const path = window.location.pathname`,
    `  if (path === '/launch') {`,
    `    container.dataset.testid = 'editor-launching'`,
    `    container.className =`,
    `      'flex h-screen w-screen items-center justify-center bg-background text-xs text-muted-foreground'`,
    `    container.textContent = OPENING_TEXT[initialLocale]`,
    `  } else {`,
    `    createRoot(container).render(<App basepath={editorBasepath(path)} />)`,
    `  }`,
    `}`,
    ''
  ].join('\n')
}

/** Manages the loopback Vite HMR server for self-hosted editor development (`--dev`). */
class EditorDevUiHost {
  /** Absolute path to `apps/part-editor`. */
  readonly #editorDir: string
  /** Diagnostic reporter receiving caught upstream proxy errors with their original `cause`. */
  readonly #reportError: (operation: string, cause: unknown) => void
  /** Temporary workspace root holding `index.html`, symlinked metadata, and generated dev files. */
  #wsRoot: string | undefined
  /** Running loopback Vite dev server handle. */
  #devServer: IRunningProjectViteDevServer | undefined

  /** Stores the editor root directory and error reporter; call `start()` to launch Vite. */
  constructor(editorDir: string, reportError: (operation: string, cause: unknown) => void) {
    this.#editorDir = editorDir
    this.#reportError = reportError
  }

  /** Bound loopback HTTP origin of the Vite dev server once started. */
  get origin(): string | undefined {
    return this.#devServer?.origin
  }

  /** Starts the shared `partCodegen` Vite dev server watching `apps/part-editor/metadata`. */
  async start(): Promise<void> {
    const repoRoot = resolve(this.#editorDir, '../..')
    const metadataDir = join(this.#editorDir, 'metadata')
    const wsRoot = realpathSync(mkdtempSync(join(tmpdir(), 'part-editor-dev-')))
    const projectsRoot = join(wsRoot, 'projects')
    const orgDir = join(projectsRoot, 'platform')
    const linkedProjectDir = join(orgDir, 'studio')
    const outDir = join(wsRoot, '.editor-dev-gen')

    mkdirSync(orgDir, { recursive: true })
    symlinkSync(metadataDir, linkedProjectDir, 'dir')

    const wsNodeModules = join(wsRoot, 'node_modules')
    const editorNodeModules = join(this.#editorDir, 'node_modules')
    if (!existsSync(wsNodeModules) && existsSync(editorNodeModules)) {
      symlinkSync(editorNodeModules, wsNodeModules, 'dir')
    }

    const localReq = createRequire(join(this.#editorDir, 'package.json'))
    const studioRoot = dirname(localReq.resolve('@migaia/part-plugin-studio/package.json'))
    writeFileSync(
      join(wsRoot, '_editor_dev.css'),
      buildDevCssEntry(join(studioRoot, 'src', 'parts'), metadataDir),
      'utf8'
    )

    const fsAllow = [
      wsRoot,
      this.#editorDir,
      join(repoRoot, 'packages'),
      join(this.#editorDir, 'node_modules'),
      join(repoRoot, 'node_modules')
    ].filter((dir) => existsSync(dir))

    let devServer: IRunningProjectViteDevServer
    try {
      devServer = await startProjectViteDevServer({
        projectsRoot,
        outDir,
        viteRoot: wsRoot,
        target: reactTarget,
        defaultProject: STUDIO_PROJECT_ID,
        projectDir: linkedProjectDir,
        base: '/',
        host: '127.0.0.1',
        port: 0,
        hmr: { path: EDITOR_DEV_HMR_WS_PATH },
        fsAllow,
        resolveAnchors: [join(this.#editorDir, 'package.json')]
      })
    } catch (error) {
      rmSync(wsRoot, { recursive: true, force: true })
      throw error
    }

    const projectOutDir = devServer.getSlotState()?.outDir ?? join(outDir, 'platform', 'studio')
    writeFileSync(
      join(wsRoot, '_editor_dev_entry.tsx'),
      buildDevClientEntry(
        toRelativeSpecifier(wsRoot, join(projectOutDir, 'app.tsx')),
        toRelativeSpecifier(wsRoot, join(projectOutDir, 'wiring.ts')),
        toRelativeSpecifier(wsRoot, join(this.#editorDir, 'src', 'text.ts'))
      ),
      'utf8'
    )
    writeFileSync(
      join(wsRoot, 'index.html'),
      devPageHtml({ api: API_PREFIX }, '/_editor_dev_entry.tsx'),
      'utf8'
    )

    this.#wsRoot = wsRoot
    this.#devServer = devServer
  }

  /** Stops the Vite dev server and removes its temporary workspace root. */
  async stop(): Promise<void> {
    const server = this.#devServer
    const wsRoot = this.#wsRoot
    this.#devServer = undefined
    this.#wsRoot = undefined
    if (server !== undefined) {
      try {
        await server.close()
      } catch (error) {
        this.#reportError('devUi.close', error)
      }
    }
    if (wsRoot !== undefined) {
      rmSync(wsRoot, { recursive: true, force: true })
    }
  }

  /** Fetches the Vite-transformed editor HTML shell (with `@vite/client` and React Refresh). */
  async proxyHtml(extraHeaders: Readonly<Record<string, string>>): Promise<Response | null> {
    if (this.#devServer === undefined) return null
    let upstream: Response
    try {
      upstream = await fetch(`${this.#devServer.origin}/`, { headers: { accept: 'text/html' } })
    } catch (error) {
      this.#reportError('devUi.proxyHtml', error)
      return null
    }
    const headers = new Headers()
    for (const [name, value] of upstream.headers) {
      if (!STRIPPED_PROXY_RESPONSE_HEADERS.has(name.toLowerCase())) headers.set(name, value)
    }
    for (const [name, value] of Object.entries(extraHeaders)) headers.set(name, value)
    return new Response(upstream.body, { status: upstream.status, headers })
  }

  /** Proxies a Vite dev module or CSS request to the loopback Vite server. */
  async proxyAsset(
    request: Request,
    url: URL,
    extraHeaders: Readonly<Record<string, string>>
  ): Promise<Response | null> {
    if (this.#devServer === undefined) return null
    const forwardHeaders = new Headers()
    for (const name of PROXY_REQUEST_HEADERS) {
      const value = request.headers.get(name)
      if (value !== null) forwardHeaders.set(name, value)
    }
    let upstream: Response
    try {
      upstream = await fetch(`${this.#devServer.origin}${url.pathname}${url.search}`, {
        method: request.method,
        headers: forwardHeaders
      })
    } catch (error) {
      this.#reportError('devUi.proxyAsset', error)
      return null
    }
    const headers = new Headers()
    for (const [name, value] of upstream.headers) {
      if (!STRIPPED_PROXY_RESPONSE_HEADERS.has(name.toLowerCase())) headers.set(name, value)
    }
    for (const [name, value] of Object.entries(extraHeaders)) headers.set(name, value)
    return new Response(upstream.body, { status: upstream.status, headers })
  }
}

/** Returns true when `val` points at the operator dev server root URL. */
function isDevRootUrl(val: unknown, devOrigin?: string): boolean {
  return val === '/' || (devOrigin !== undefined && (val === devOrigin || val === `${devOrigin}/`))
}

/** Rewrites root `'/'` preview URLs in `/__part/projects` and `/__part/state` to `PREVIEW_PREFIX`. */
function rewritePreviewUrls(payload: unknown, devOrigin?: string): unknown {
  if (payload === null || typeof payload !== 'object' || Array.isArray(payload)) return payload
  /** Mutable shallow clone of the JSON object. */
  const copy = { ...(payload as Record<string, unknown>) }
  if (isDevRootUrl(copy.previewUrl, devOrigin)) copy.previewUrl = `${PREVIEW_PREFIX}/`
  if (Array.isArray(copy.projects)) {
    /** Rewritten project summaries list. */
    const nextProjects: unknown[] = []
    for (const item of copy.projects) {
      if (item !== null && typeof item === 'object' && !Array.isArray(item)) {
        const entry = item as Record<string, unknown>
        nextProjects.push(
          isDevRootUrl(entry.previewUrl, devOrigin)
            ? { ...entry, previewUrl: `${PREVIEW_PREFIX}/` }
            : entry
        )
      } else {
        nextProjects.push(item)
      }
    }
    copy.projects = nextProjects
  }
  return copy
}

/**
 * Address of the page that sent `request`, or undefined without a usable `Referer`. All tabs share
 * one session cookie, so this is how a tab still open on another project is recognized.
 */
function senderPage(request: Request): URL | undefined {
  /** `Referer` header. */
  const referer = request.headers.get('referer')
  return referer !== null && URL.canParse(referer) ? new URL(referer) : undefined
}

/** Copy of a catalog answer for the browser without the hidden `TS-` headers and cookie headers. */
function toBrowser(answer: ICatalogAnswer, extra: Readonly<Record<string, string>>): Response {
  /** Browser headers. */
  const headers = new Headers()
  for (const [name, value] of answer.response.headers)
    if (!HIDDEN_HEADERS.has(name) && name !== 'set-cookie' && name !== 'content-length')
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
  /** Built page module bytes (non-dev mode). */
  #bundle: Uint8Array<ArrayBuffer> | undefined
  /** Compiled Tailwind v4 + shadcn theme stylesheet served at `/app.css` (non-dev mode). */
  #stylesheet = ''
  /** Shared Vite HMR dev server backing the self-hosted editor UI when `--dev` is enabled. */
  #devUi: EditorDevUiHost | undefined
  /** Running server. */
  #server: Server<IHmrWsData> | undefined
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
    this.#workspaces = new CatalogWorkspaceManager(this.#catalog, dirname(SERVER_DIR), {
      ...(options.maxPreviewSlots === undefined ? {} : { maxSlots: options.maxPreviewSlots }),
      ...(options.previewIdleMs === undefined ? {} : { idleMs: options.previewIdleMs }),
      onError: (operation, cause) => this.#reportError(`workspace.${operation}`, cause)
    })
  }

  /** Reports a caught internal or upstream error while preserving the original error on `cause`. */
  #reportError(operation: string, cause: unknown): void {
    /** Canonical summary line naming the failing operation. */
    const message = ServerText.operationFailed(operation)
    if (this.#options.onError !== undefined) {
      this.#options.onError({ operation, message, cause })
      return
    }
    console.error(message, { cause })
  }

  /**
   * Parses an optional JSON request body, reporting malformed non-empty payloads via
   * `#reportError`.
   */
  async #readJsonBody(
    request: Request,
    operation: string
  ): Promise<Readonly<Record<string, unknown>>> {
    let rawText: string
    try {
      rawText = await request.text()
    } catch (error) {
      this.#reportError(`${operation}.readBody`, error)
      return {}
    }
    if (rawText.trim().length === 0) return {}
    try {
      const parsed: unknown = JSON.parse(rawText)
      return parsed !== null && typeof parsed === 'object' && !Array.isArray(parsed)
        ? (parsed as Readonly<Record<string, unknown>>)
        : {}
    } catch (error) {
      this.#reportError(`${operation}.parseJson`, error)
      return {}
    }
  }

  /** Rebuilds the editor JS bundle and Tailwind v4 CSS via the canonical Vite pipeline. */
  async #buildClientAssets(): Promise<void> {
    const editorDir = dirname(SERVER_DIR)
    const localReq = createRequire(join(editorDir, 'package.json'))
    const shadcnPkg = localReq.resolve('@migaia/part-plugin-shadcn/package.json')
    const shadcnRoot = dirname(shadcnPkg)
    const studioRoot = dirname(localReq.resolve('@migaia/part-plugin-studio/package.json'))
    const themeCssPath = join(shadcnRoot, 'src', 'theme.css')
    /** Built JS and CSS produced by the shared `@migaia/part-host` Vite pipeline. */
    const built = await buildAppClientBundle({
      appDir: editorDir,
      entry: join(SERVER_DIR, 'client', 'main.tsx'),
      dev: false,
      cssRoots: [
        join(editorDir, 'metadata'),
        join(studioRoot, 'src', 'parts'),
        join(shadcnRoot, 'src', 'ui'),
        join(shadcnRoot, 'src', 'parts'),
        join(shadcnRoot, 'src', 'tianshu')
      ],
      baseCss: readFileSync(themeCssPath, 'utf8'),
      baseDir: dirname(themeCssPath),
      cssResolveFrom: shadcnPkg
    })
    this.#bundle = built.js
    this.#stylesheet = built.css
  }

  /**
   * Starts the client asset pipeline (Vite HMR in `--dev` mode, static bundle otherwise) and
   * listens.
   */
  async start(port: number): Promise<string> {
    if (this.#options.dev === true) {
      const devUi = new EditorDevUiHost(dirname(SERVER_DIR), (operation, cause) =>
        this.#reportError(operation, cause)
      )
      await devUi.start()
      this.#devUi = devUi
    } else {
      await this.#buildClientAssets()
    }
    this.#server = Bun.serve<IHmrWsData>({
      hostname: '127.0.0.1',
      port,
      fetch: (request, server) => this.#respond(request, server),
      websocket: {
        open: (ws) => {
          ws.data.bridge = new ViteHmrWsBridge(ws, ws.data.upstreamUrl, ws.data.protocol)
        },
        message: (ws, message) => {
          ws.data.bridge?.sendFromClient(message)
        },
        close: (ws) => {
          ws.data.bridge?.close()
          ws.data.bridge = undefined
        }
      }
    })
    return `http://127.0.0.1:${this.#server.port}/`
  }

  /** Stops listening and disposes materialized workspaces and any `--dev` Vite HMR host. */
  async stop(): Promise<void> {
    const devUi = this.#devUi
    this.#devUi = undefined
    if (devUi !== undefined) await devUi.stop()
    await this.#workspaces.dispose()
    await this.#server?.stop(true)
  }

  /** Upgrades an authenticated `--dev` editor HMR WebSocket request to the loopback Vite server. */
  #upgradeDevUiWs(request: Request, url: URL, server: Server<IHmrWsData>): Response | undefined {
    const origin = this.#devUi?.origin
    if (origin === undefined) return notFound()
    /** Target loopback WebSocket URL on the self-hosted editor Vite server. */
    const upstreamUrl = `${origin.replace(/^http/, 'ws')}${url.pathname}${url.search}`
    /** Negotiated WebSocket subprotocol (e.g. `vite-hmr`). */
    const rawProto = request.headers.get('sec-websocket-protocol')
    const protocol = rawProto?.split(',')[0]?.trim() || undefined
    /** True when Bun accepted the WebSocket upgrade. */
    const upgraded = server.upgrade(request, {
      data: {
        upstreamUrl,
        ...(protocol === undefined ? {} : { protocol })
      },
      ...(protocol === undefined ? {} : { headers: { 'sec-websocket-protocol': protocol } })
    })
    return upgraded ? undefined : notFound()
  }

  /** Upgrades an authenticated `/__preview/*` WebSocket request to relay Vite HMR frames. */
  async #upgradePreviewWs(
    request: Request,
    url: URL,
    session: ISession,
    address: string,
    server: Server<IHmrWsData>
  ): Promise<Response | undefined> {
    /** Upstream loopback Vite HTTP origin. */
    const upstreamOrigin =
      this.#devServer !== undefined
        ? this.#devServer
        : await this.#workspaces.resolvePreviewWsTarget(session.binding, session.id, address)
    if (upstreamOrigin === null) return notFound()
    /**
     * Upstream Vite path (operator `--dev-server` runs at `/`; cloud preview runs at
     * `/__preview/`).
     */
    const upstreamPath =
      this.#devServer !== undefined && url.pathname.startsWith(`${PREVIEW_PREFIX}/`)
        ? url.pathname.slice(PREVIEW_PREFIX.length)
        : url.pathname
    /** Target loopback WebSocket URL. */
    const upstreamUrl = `${upstreamOrigin.replace(/^http/, 'ws')}${upstreamPath}${url.search}`
    /** Negotiated WebSocket subprotocol (e.g. `vite-hmr`). */
    const rawProto = request.headers.get('sec-websocket-protocol')
    const protocol = rawProto?.split(',')[0]?.trim() || undefined
    /** True when Bun accepted the WebSocket upgrade. */
    const upgraded = server.upgrade(request, {
      data: {
        upstreamUrl,
        ...(protocol === undefined ? {} : { protocol })
      },
      ...(protocol === undefined ? {} : { headers: { 'sec-websocket-protocol': protocol } })
    })
    return upgraded ? undefined : notFound()
  }

  /** Routes one HTTP or WebSocket upgrade request. */
  async #respond(request: Request, server: Server<IHmrWsData>): Promise<Response | undefined> {
    /** Client remote IP address. */
    const address = server.requestIP(request)?.address ?? ''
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
    if (namesOtherProject(path, session.binding)) return notFound()
    /** Page the request comes from; opening a page itself is decided by its own address. */
    const sender = isEditorPagePath(path) ? undefined : senderPage(request)
    if (sender !== undefined && namesOtherProject(sender.pathname, session.binding)) {
      const locale = normalizeUiLocale(sender.searchParams.get('lang') ?? '')
      return Response.json({ ok: false, error: OTHER_PROJECT_TEXT[locale] }, { status: 409 })
    }
    if (request.headers.get('upgrade')?.toLowerCase() === 'websocket') {
      if (path === EDITOR_DEV_HMR_WS_PATH && this.#devUi !== undefined) {
        return this.#upgradeDevUiWs(request, url, server)
      }
      if (path === PREVIEW_PREFIX || path.startsWith(`${PREVIEW_PREFIX}/`)) {
        return this.#upgradePreviewWs(request, url, session, address, server)
      }
    }
    if (request.method === 'GET' && isEditorPagePath(path)) return this.#page(session)
    if (
      this.#devUi !== undefined &&
      (request.method === 'GET' || request.method === 'HEAD') &&
      isEditorDevAssetPath(path)
    ) {
      const assetResponse = await this.#devUi.proxyAsset(
        request,
        url,
        slideHeaders(session.id, session.me.response)
      )
      return assetResponse ?? notFound()
    }
    if (path === APP_PATH && request.method === 'GET' && this.#bundle !== undefined)
      return new Response(this.#bundle, {
        headers: {
          'content-type': 'text/javascript',
          ...slideHeaders(session.id, session.me.response)
        }
      })
    if (path === CSS_PATH && request.method === 'GET' && this.#devUi === undefined)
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
        request,
        url,
        session.binding,
        session.id,
        address
      )
      if (livePreview !== null) return livePreview
      return this.#proxyCatalogPreview(request, url, session, address)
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
    let upstream: Response
    try {
      upstream = await fetch(`${devOrigin}${upstreamPath}${url.search}`, {
        method: request.method,
        headers: forwardHeaders,
        ...(request.method === 'GET' || request.method === 'HEAD'
          ? {}
          : { body: await request.arrayBuffer() })
      })
    } catch (error) {
      this.#reportError('proxyOperatorDevServer.fetch', error)
      return notFound()
    }
    if (
      request.method === 'GET' &&
      upstream.ok &&
      (url.pathname === '/__part/projects' || url.pathname === '/__part/state')
    ) {
      try {
        const body: unknown = await upstream.json()
        return json(rewritePreviewUrls(body, devOrigin))
      } catch (error) {
        this.#reportError('proxyOperatorDevServer.json', error)
      }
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
    } catch (error) {
      this.#reportError('session.authMe', error)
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

  /** Page shell; serves Vite-transformed HMR HTML in `--dev` mode, else the static bundle shell. */
  async #page(session: ISession): Promise<Response> {
    const headers = slideHeaders(session.id, session.me.response)
    if (this.#devUi !== undefined) {
      return (await this.#devUi.proxyHtml(headers)) ?? notFound()
    }
    return new Response(pageHtml({ api: API_PREFIX }), {
      headers: {
        'content-type': 'text/html; charset=utf-8',
        ...headers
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
    if (path === '/logout' && request.method === 'POST') return this.#logout(session, address)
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
      let preview: ICatalogAnswer
      try {
        preview = await this.#catalog.workspaceCommand(
          session.binding,
          'preview.url',
          input,
          session.id,
          address
        )
      } catch (error) {
        this.#reportError('resolveCatalogPreviewUrl', error)
        continue
      }
      const url = (preview.body as { output?: { url?: string | null } } | undefined)?.output?.url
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
    } catch (error) {
      this.#reportError('isSelfEditorUrl', error)
      return true
    }
  }

  /** Proxies `/__preview/*` to the catalog-hosted project preview when no `--dev-server` is set. */
  async #proxyCatalogPreview(
    request: Request,
    url: URL,
    session: ISession,
    address: string
  ): Promise<Response> {
    /** Upstream preview URL configured for the project in the catalog. */
    const base = await this.#resolveCatalogPreviewUrl(session, address)
    if (base === null) {
      return previewUnavailable(request)
    }
    /** Sub-path below `/__preview`. */
    const suffix =
      url.pathname === PREVIEW_PREFIX || url.pathname === `${PREVIEW_PREFIX}/`
        ? ''
        : url.pathname.slice(PREVIEW_PREFIX.length)
    /** Resolved upstream target URL. */
    const target = `${base.replace(/\/$/, '')}${suffix}${url.search}`
    let upstream: Response
    try {
      upstream = await fetch(target)
    } catch (error) {
      this.#reportError('proxyCatalogPreview', error)
      return previewUnavailable(request)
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

  /**
   * `POST {api}/logout`: revokes the editor session server-side via `auth.logout` and clears
   * cookie.
   */
  async #logout(session: ISession, address: string): Promise<Response> {
    this.#localBindings.delete(session.id)
    /** Catalog `auth.logout` revocation response. */
    let answer: ICatalogAnswer
    try {
      answer = await this.#catalog.command('auth.logout', {}, session.id, address)
    } catch (error) {
      this.#reportError('logout', error)
      return new Response(JSON.stringify({ ok: false, error: ServerText.catalogLogoutFailed }), {
        status: 502,
        headers: { 'content-type': 'application/json' }
      })
    }
    if (!answer.response.ok && !answer.ended) {
      return toBrowser(answer, {})
    }
    return new Response(JSON.stringify({ ok: true }), {
      status: 200,
      headers: { 'content-type': 'application/json', 'set-cookie': clearCookie() }
    })
  }

  /** `POST {api}/publish`: triggers an authenticated `build.enqueue` for the active project. */
  async #publish(request: Request, session: ISession, address: string): Promise<Response> {
    const raw = (await this.#readJsonBody(request, 'publish')) as { readonly env?: unknown }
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
    const hashes = ((await this.#readJsonBody(request, 'assetUrls')) as { hashes?: unknown }).hashes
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
    let response: Response
    try {
      response = await this.#catalog.asset(path, claim.session)
    } catch (error) {
      this.#reportError('asset.fetch', error)
      return notFound()
    }
    if (!response.ok) return notFound()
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
    const body = (await this.#readJsonBody(request, 'launch')) as {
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
    const trimmedLang = rawLang.trim()
    const langQuery = trimmedLang.length > 0 ? `?lang=${normalizeUiLocale(trimmedLang)}` : ''
    /** Address of the item the editor opens first; only one the editor can show is passed on. */
    const open = url.searchParams.get('open') ?? ''
    const openQuery =
      editorTarget(open) === undefined
        ? ''
        : `${langQuery === '' ? '?' : '&'}open=${encodeURIComponent(open)}`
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
          return Response.json({ error: ServerText.localDevOriginNotLoopback }, { status: 400 })
        }
        validatedLocalOrigin = parsed.origin
      } catch (error) {
        this.#reportError('launch.devOrigin', error)
        return Response.json({ error: ServerText.localDevOriginInvalid }, { status: 400 })
      }
    }
    /** Redemption. */
    let answer: ICatalogAnswer
    try {
      answer = await this.#catalog.redeem(ticket, address)
    } catch (error) {
      this.#reportError('launch.redeem', error)
      return notFound()
    }
    /** Session id and lifetime. */
    const id = answer.response.headers.get(CatalogHeader.sessionSet)
    const maxAge = answer.response.headers.get(CatalogHeader.sessionMaxAge)
    /** Redeemed scope. */
    const scope = (answer.body as { output?: IEditorBinding } | undefined)?.output
    if (
      answer.response.status !== 200 ||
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
        url: `${projectEditorPath(scope)}${langQuery}${openQuery}`,
        mode: validatedLocalOrigin !== undefined ? 'local' : 'cloud'
      },
      { 'set-cookie': setCookie(id, maxAge) }
    )
  }
}
