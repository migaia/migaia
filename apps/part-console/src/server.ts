/**
 * `ConsoleServer`: the stateless 5176 server. It serves the console page and assets (pre-built
 * static bundle in production; shared `@migaia/part-host/vite` `startProjectViteDevServer` with
 * React Fast Refresh and Tailwind v4 HMR in `--dev` mode), forwards the `/api` whitelist to the
 * catalog through `CatalogRelay`, and swaps the catalog's session for the console's own cookie.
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
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { buildAppClientBundle } from '@migaia/part-host'
import {
  startProjectViteDevServer,
  type IRunningProjectViteDevServer
} from '@migaia/part-host/vite'
import { reactTarget } from '@migaia/part-plugin-react'
import { ERROR_SOURCE, PartConsoleErrorCode } from './error-code.ts'
import { CatalogRelay } from './relay.ts'
import {
  API_PREFIX,
  APP_CSS_PATH,
  APP_PATH,
  CONSOLE_ROOT_ID,
  ConsoleServerText,
  DEV_ENTRY_PATH,
  DEV_PAGE_HEADERS,
  PAGE_HEADERS,
  THEME_INIT_PATH,
  THEME_INIT_SCRIPT,
  pageDevHtml,
  pageHtml
} from './text.ts'

/** Server configuration. */
export type IConsoleServerOptions = {
  /** Catalog service base URL. */
  readonly service: string
  /** App client credential of the console app (memory only; never logged or sent to the page). */
  readonly appClient: string
  /** Development mode: serves live Vite HMR and enables the dev outbox and gallery. */
  readonly dev: boolean
  /** Page entry to bundle; defaults to `src/client/main.tsx`. */
  readonly entry?: string
}

/** Package directory of `apps/part-console`. */
const CONSOLE_APP_DIR = resolve(dirname(fileURLToPath(import.meta.url)), '..')

/** Monorepo root directory allowed by Vite's `server.fs.allow` in `--dev` mode. */
const REPO_ROOT_DIR = resolve(CONSOLE_APP_DIR, '..', '..')

/** Default page entry. */
const DEFAULT_ENTRY = join(CONSOLE_APP_DIR, 'src', 'client', 'main.tsx')

/** Generated theme CSS from `metadata/themes/tianshu.ts` (`defineTheme`). */
const GENERATED_THEME_CSS_PATH = join(CONSOLE_APP_DIR, 'src', 'generated', 'theme.css')

/** Normative `@migaia/part-plugin-shadcn/theme.css` path resolved from the workspace package. */
const SHADCN_THEME_CSS_PATH = fileURLToPath(
  import.meta.resolve('@migaia/part-plugin-shadcn/theme.css')
)

/** Console metadata directory mounted into the shared Vite dev server in `--dev` mode. */
const CONSOLE_METADATA_DIR = join(CONSOLE_APP_DIR, 'metadata')

/** Canonical `<org>/<project>` slot id matching `metadata/part.project.json`. */
const CONSOLE_DEV_ORG = 'migaia'

/** Canonical project id matching `metadata/part.project.json`. */
const CONSOLE_DEV_PROJECT = 'part-console'

/** Canonical `<org>/<project>` identifier passed to `startProjectViteDevServer`. */
const CONSOLE_DEV_PROJECT_ID = `${CONSOLE_DEV_ORG}/${CONSOLE_DEV_PROJECT}`

/** Virtual Tailwind base stylesheet written in the temporary dev bridge root. */
const DEV_CSS_PATH = '/_console_dev.css'

/** Generated theme stylesheet path served through `#devVite`. */
const DEV_GENERATED_THEME_PATH = `/generated/${CONSOLE_DEV_ORG}/${CONSOLE_DEV_PROJECT}/theme.css`

/** Request header names stripped before proxying to the loopback Vite dev server. */
const STRIP_PROXY_REQ_HEADERS: ReadonlySet<string> = new Set([
  'host',
  'connection',
  'content-length',
  'accept-encoding'
])

/** Response header names stripped when relaying a Vite dev server response. */
const STRIP_PROXY_RES_HEADERS: ReadonlySet<string> = new Set([
  'content-length',
  'transfer-encoding',
  'connection'
])

/**
 * Attaches the console code and domain to a native error without replacing it, so the native type
 * and stack stay intact.
 */
function withCode<TError extends Error>(error: TError, code: string): TError {
  Object.defineProperty(error, 'code', { value: code, enumerable: true, configurable: true })
  Object.defineProperty(error, 'source', {
    value: ERROR_SOURCE,
    enumerable: true,
    configurable: true
  })
  return error
}

/**
 * Scopes generated `[data-theme=...]` blocks to `:root[data-theme=...]` so console tokens override
 * shadcn defaults.
 */
function scopeGeneratedThemeCss(css: string): string {
  return css.replace(/(?<!:root)\[data-theme=/g, ':root[data-theme=')
}

/** Returns true when `pathname` targets an internal Vite or generated module route, not an SPA page. */
function isViteModulePath(pathname: string): boolean {
  return (
    pathname.startsWith('/@') ||
    pathname.startsWith('/__part/') ||
    pathname.startsWith('/node_modules/') ||
    pathname.startsWith('/generated/') ||
    pathname.startsWith('/projects/') ||
    pathname === DEV_ENTRY_PATH ||
    pathname === DEV_CSS_PATH
  )
}

/** Builds the thin Vite dev client entry source written inside the temporary dev bridge root. */
function buildDevEntrySource(): string {
  /** Relative path from bridge root to the generated console output directory. */
  const genBase = `./generated/${CONSOLE_DEV_ORG}/${CONSOLE_DEV_PROJECT}`
  return [
    "import { RouterBridgeContext, routePrefetchRegistry } from '@migaia/part-plugin-router/runtime'",
    "import { createRoot } from 'react-dom/client'",
    `import '.${DEV_CSS_PATH}'`,
    `import { App } from '${genBase}/app.tsx'`,
    `import { bootApp } from '${genBase}/boot.ts'`,
    `import '${genBase}/theme.css'`,
    '',
    "void (RouterBridgeContext !== undefined && typeof routePrefetchRegistry?.registerRoutes === 'function')",
    'bootApp()',
    `const container = document.getElementById(${JSON.stringify(CONSOLE_ROOT_ID)})`,
    'if (container !== null) createRoot(container).render(<App />)',
    ''
  ].join('\n')
}

/** Creates the temporary Vite bridge workspace linking `metadata/` and `node_modules`. */
function createConsoleDevBridge(): {
  readonly bridgeRoot: string
  readonly projectsRoot: string
  readonly outDir: string
} {
  /** Temporary Vite root directory removed on `ConsoleServer.stop()`. */
  const bridgeRoot = realpathSync(mkdtempSync(join(tmpdir(), 'part-console-vite-dev-')))
  /** Projects directory scanned by `partCodegen`. */
  const projectsRoot = join(bridgeRoot, 'projects')
  /** Organization directory inside `projectsRoot`. */
  const orgDir = join(projectsRoot, CONSOLE_DEV_ORG)
  /** Non-dot generated output directory so Tailwind v4 scans emitted pages automatically. */
  const outDir = join(bridgeRoot, 'generated')
  /**
   * Realpath of console metadata so Tailwind v4 scans all custom parts and page JSONs across
   * symlinks.
   */
  const realMetadataDir = realpathSync(CONSOLE_METADATA_DIR)
  mkdirSync(orgDir, { recursive: true })
  symlinkSync(realMetadataDir, join(orgDir, CONSOLE_DEV_PROJECT), 'dir')
  /** Workspace `node_modules` directory linked into `bridgeRoot` for Vite resolution. */
  const appNodeModules = join(CONSOLE_APP_DIR, 'node_modules')
  const sourceNodeModules = existsSync(appNodeModules)
    ? appNodeModules
    : join(REPO_ROOT_DIR, 'node_modules')
  if (existsSync(sourceNodeModules)) {
    symlinkSync(sourceNodeModules, join(bridgeRoot, 'node_modules'), 'dir')
  }
  /** Dev Tailwind entrypoint scanning both realpath metadata and generated pages. */
  const devCss = [
    "@import '@migaia/part-plugin-shadcn/theme.css';",
    `@source ${JSON.stringify(realMetadataDir)};`,
    '@source "./generated";',
    ''
  ].join('\n')
  writeFileSync(join(bridgeRoot, DEV_CSS_PATH.slice(1)), devCss, 'utf8')
  writeFileSync(join(bridgeRoot, DEV_ENTRY_PATH.slice(1)), buildDevEntrySource(), 'utf8')
  writeFileSync(join(bridgeRoot, 'index.html'), `${pageDevHtml()}\n`, 'utf8')
  return { bridgeRoot, projectsRoot, outDir }
}

/** Serves the console; see the module comment. */
export class ConsoleServer {
  /** Options. */
  readonly #options: IConsoleServerOptions
  /** Forwarding to the catalog. */
  readonly #relay: CatalogRelay
  /** Aborts every forward in flight when the server stops. */
  readonly #stopping = new AbortController()
  /** Built page module bytes (production mode or custom entry override). */
  #bundle: Uint8Array<ArrayBuffer> | undefined
  /** Console CSS stylesheet served at `/app.css` (production mode or custom entry override). */
  #css = ''
  /** Running HTTP server; undefined before start and after stop. */
  #server: ReturnType<typeof Bun.serve> | undefined
  /** Running shared Vite dev server with HMR when `dev: true` and no custom `entry` is set. */
  #devVite: IRunningProjectViteDevServer | undefined
  /** Temporary bridge directory created for `#devVite` and removed on `stop()`. */
  #devBridgeRoot: string | undefined

  /** Holds the options; nothing starts until `start`. */
  constructor(options: IConsoleServerOptions) {
    this.#options = options
    this.#relay = new CatalogRelay(options.service, options.appClient)
  }

  /** True when this server runs on the shared Vite HMR dev server. */
  #usesViteDevServer(): boolean {
    return this.#options.dev && this.#options.entry === undefined
  }

  /** Bundles the client entrypoint and compiles `/app.css` via the canonical Vite pipeline. */
  async #buildAssets(): Promise<void> {
    const shadcnRoot = dirname(dirname(SHADCN_THEME_CSS_PATH))
    const hasShadcnTheme = existsSync(SHADCN_THEME_CSS_PATH)
    /** Generated `defineTheme` tokens CSS from `metadata/themes/tianshu.ts`. */
    const themeCss = existsSync(GENERATED_THEME_CSS_PATH)
      ? scopeGeneratedThemeCss(readFileSync(GENERATED_THEME_CSS_PATH, 'utf8'))
      : ''
    /** Built JS and CSS produced by the shared `@migaia/part-host` Vite pipeline. */
    let built: Awaited<ReturnType<typeof buildAppClientBundle>>
    try {
      built = await buildAppClientBundle({
        appDir: CONSOLE_APP_DIR,
        entry: this.#options.entry ?? DEFAULT_ENTRY,
        dev: false,
        ...(hasShadcnTheme
          ? {
              cssRoots: [
                join(CONSOLE_APP_DIR, 'metadata'),
                join(CONSOLE_APP_DIR, 'src', 'generated'),
                join(shadcnRoot, 'src', 'ui'),
                join(shadcnRoot, 'src', 'parts'),
                join(shadcnRoot, 'src', 'tianshu')
              ],
              baseCss: readFileSync(SHADCN_THEME_CSS_PATH, 'utf8'),
              baseDir: dirname(SHADCN_THEME_CSS_PATH),
              cssResolveFrom: join(shadcnRoot, 'package.json')
            }
          : {}),
        ...(themeCss.length > 0 ? { appendCss: themeCss } : {})
      })
    } catch (error) {
      throw withCode(
        new AggregateError(
          (error as { errors?: unknown[] }).errors ?? [error],
          ConsoleServerText.bundleFailed,
          { cause: error }
        ),
        PartConsoleErrorCode.bundleFailed
      )
    }
    this.#bundle = built.js
    this.#css = built.css.length > 0 ? built.css : themeCss
  }

  /** Launches the shared Vite dev server with `partCodegen` (React Fast Refresh + Tailwind HMR). */
  async #startDevVite(): Promise<void> {
    const bridge = createConsoleDevBridge()
    this.#devBridgeRoot = bridge.bridgeRoot
    try {
      this.#devVite = await startProjectViteDevServer({
        projectsRoot: bridge.projectsRoot,
        outDir: bridge.outDir,
        viteRoot: bridge.bridgeRoot,
        target: reactTarget,
        defaultProject: CONSOLE_DEV_PROJECT_ID,
        projectDir: realpathSync(CONSOLE_METADATA_DIR),
        fsAllow: [CONSOLE_APP_DIR, bridge.bridgeRoot, REPO_ROOT_DIR],
        resolveAnchors: [join(CONSOLE_APP_DIR, 'package.json')]
      })
    } catch (error) {
      rmSync(bridge.bridgeRoot, { recursive: true, force: true })
      this.#devBridgeRoot = undefined
      throw withCode(
        new AggregateError(
          (error as { errors?: unknown[] }).errors ?? [error],
          ConsoleServerText.bundleFailed,
          { cause: error }
        ),
        PartConsoleErrorCode.bundleFailed
      )
    }
  }

  /** Forwards a non-API dev request to `#devVite`, preserving HMR assets and dev CSP headers. */
  async #proxyVite(request: Request, url: URL): Promise<Response> {
    const devVite = this.#devVite
    if (devVite === undefined) {
      return new Response(ConsoleServerText.devViteUnavailable, { status: 503 })
    }
    /** Forwarded request headers normalized for loopback HTTP proxying. */
    const reqHeaders = new Headers()
    for (const [key, value] of request.headers.entries()) {
      if (!STRIP_PROXY_REQ_HEADERS.has(key.toLowerCase())) reqHeaders.set(key, value)
    }
    reqHeaders.set('accept-encoding', 'identity')
    /** Last path segment checked for a static file extension. */
    const lastSegment = url.pathname.split('/').at(-1) ?? ''
    if (
      request.method === 'GET' &&
      !lastSegment.includes('.') &&
      !isViteModulePath(url.pathname) &&
      !(reqHeaders.get('accept') ?? '').includes('text/html')
    ) {
      reqHeaders.set('accept', 'text/html, */*')
    }
    /** Target loopback Vite URL. */
    const targetUrl = `${devVite.origin}${url.pathname}${url.search}`
    /** Whether the HTTP method carries a request body. */
    const hasBody = request.method !== 'GET' && request.method !== 'HEAD'
    try {
      /** Upstream Vite dev server response. */
      const upstream = await fetch(targetUrl, {
        method: request.method,
        headers: reqHeaders,
        ...(hasBody ? { body: await request.arrayBuffer() } : {}),
        redirect: 'manual',
        signal: AbortSignal.any([request.signal, this.#stopping.signal])
      })
      /** Relayed response headers. */
      const resHeaders = new Headers()
      for (const [key, value] of upstream.headers.entries()) {
        if (!STRIP_PROXY_RES_HEADERS.has(key.toLowerCase())) resHeaders.set(key, value)
      }
      const contentType = resHeaders.get('content-type') ?? ''
      if (contentType.includes('text/html')) {
        for (const [key, value] of Object.entries(DEV_PAGE_HEADERS)) resHeaders.set(key, value)
      }
      if (url.pathname === DEV_GENERATED_THEME_PATH && upstream.ok) {
        const scopedCssModule = scopeGeneratedThemeCss(await upstream.text())
        return new Response(scopedCssModule, { status: upstream.status, headers: resHeaders })
      }
      return new Response(upstream.body, { status: upstream.status, headers: resHeaders })
    } catch (error) {
      if (this.#stopping.signal.aborted || request.signal.aborted) {
        return new Response(null, { status: 499 })
      }
      console.error(ConsoleServerText.devViteLog, error)
      return new Response(ConsoleServerText.devViteUnavailable, { status: 502 })
    }
  }

  /**
   * Prepares client assets (shared Vite dev server with HMR in `--dev` mode, or production static
   * bundle otherwise), then listens on `127.0.0.1:port`; returns the page URL.
   */
  async start(port: number): Promise<string> {
    if (this.#usesViteDevServer()) {
      await this.#startDevVite()
    } else {
      await this.#buildAssets()
    }
    this.#server = Bun.serve({
      hostname: '127.0.0.1',
      port,
      idleTimeout: 0,
      fetch: (request, server) => this.#respond(request, server.requestIP(request)?.address ?? '')
    })
    return `http://127.0.0.1:${this.#server.port}/`
  }

  /** Stops accepting connections, shuts down the shared Vite dev server, and aborts forwards. */
  async stop(): Promise<void> {
    /** Server to stop. */
    const server = this.#server
    this.#server = undefined
    this.#stopping.abort()
    if (server !== undefined) await server.stop(true)
    /** Running Vite dev server to close. */
    const devVite = this.#devVite
    this.#devVite = undefined
    if (devVite !== undefined) await devVite.close()
    /** Temporary Vite bridge workspace to remove. */
    const bridgeRoot = this.#devBridgeRoot
    this.#devBridgeRoot = undefined
    if (bridgeRoot !== undefined) rmSync(bridgeRoot, { recursive: true, force: true })
  }

  /** Routes one request: `/theme-init.js`, `/api` relay, Vite dev proxy, or static bundle. */
  async #respond(request: Request, address: string): Promise<Response> {
    /** Parsed request URL. */
    const url = new URL(request.url)
    /** Request pathname. */
    const path = url.pathname
    if (path === '/dev/gallery' && !this.#options.dev) {
      return new Response(null, { status: 404 })
    }
    if (path === THEME_INIT_PATH && request.method === 'GET') {
      return new Response(THEME_INIT_SCRIPT, {
        headers: {
          'content-type': 'text/javascript; charset=utf-8',
          'x-content-type-options': 'nosniff'
        }
      })
    }
    if (path.startsWith(`${API_PREFIX}/`)) {
      return this.#relay.forward(
        request,
        { address },
        AbortSignal.any([request.signal, this.#stopping.signal])
      )
    }
    if (this.#devVite !== undefined) {
      return this.#proxyVite(request, url)
    }
    if (path === APP_PATH && request.method === 'GET') {
      return new Response(this.#bundle, {
        headers: {
          'content-type': 'text/javascript',
          'x-content-type-options': 'nosniff'
        }
      })
    }
    if (path === APP_CSS_PATH && request.method === 'GET') {
      return new Response(this.#css, {
        headers: {
          'content-type': 'text/css; charset=utf-8',
          'x-content-type-options': 'nosniff'
        }
      })
    }
    /** Last path segment checked for a static file extension. */
    const lastSegment = path.split('/').at(-1) ?? ''
    if (request.method === 'GET' && !lastSegment.includes('.')) {
      return new Response(pageHtml({ dev: this.#options.dev }), { headers: PAGE_HEADERS })
    }
    return new Response(null, { status: 404 })
  }
}
