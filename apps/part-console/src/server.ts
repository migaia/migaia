/**
 * `ConsoleServer`: the stateless 5176 server. It does three things only: returns the page and its
 * bundle, forwards the `/api` whitelist to the catalog through `CatalogRelay`, and swaps the
 * catalog's session for the console's own cookie. It holds the start options, the bundle and the
 * HTTP server; sessions live only in the cookie and in the catalog.
 */
import { existsSync, readFileSync, watch, type FSWatcher } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { compileProjectTailwindCss } from '@migaia/part-host'
import { emitConsoleMetadata } from './codegen-console.ts'
import { ERROR_SOURCE, PartConsoleErrorCode } from './error-code.ts'
import { CatalogRelay } from './relay.ts'
import {
  API_PREFIX,
  APP_CSS_PATH,
  APP_PATH,
  ConsoleServerText,
  DEV_VERSION_PATH,
  PAGE_HEADERS,
  THEME_INIT_PATH,
  THEME_INIT_SCRIPT,
  pageHtml
} from './text.ts'

/** Server configuration. */
export type IConsoleServerOptions = {
  /** Catalog service base URL. */
  readonly service: string
  /** App client credential of the console app (memory only; never logged or sent to the page). */
  readonly appClient: string
  /** Development mode: the page shows the outbox. */
  readonly dev: boolean
  /** Page entry to bundle; defaults to `src/client/main.tsx`. */
  readonly entry?: string
}

/** Default page entry. */
const DEFAULT_ENTRY = join(dirname(fileURLToPath(import.meta.url)), 'client', 'main.tsx')

/** Generated theme CSS from `metadata/themes/tianshu.ts` (`defineTheme`). */
const GENERATED_THEME_CSS_PATH = join(
  dirname(fileURLToPath(import.meta.url)),
  'generated',
  'theme.css'
)

/** Normative `@migaia/part-plugin-shadcn/theme.css` path resolved from the workspace package. */
const SHADCN_THEME_CSS_PATH = fileURLToPath(
  import.meta.resolve('@migaia/part-plugin-shadcn/theme.css')
)

/** Console metadata directory watched in `--dev` mode for live codegen rebuilds. */
const CONSOLE_METADATA_DIR = join(dirname(fileURLToPath(import.meta.url)), '..', 'metadata')

/** Console client directory watched in `--dev` mode for CSS/bootstrap rebuilds. */
const CONSOLE_CLIENT_DIR = join(dirname(fileURLToPath(import.meta.url)), 'client')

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

/** Serves the console; see the module comment. */
export class ConsoleServer {
  /** Options. */
  readonly #options: IConsoleServerOptions
  /** Forwarding to the catalog. */
  readonly #relay: CatalogRelay
  /** Aborts every forward in flight when the server stops. */
  readonly #stopping = new AbortController()
  /** Built page module. */
  #bundle: Blob | undefined
  /** Console CSS stylesheet served at `/app.css`. */
  #css = ''
  /** Running HTTP server; undefined before start and after stop. */
  #server: ReturnType<typeof Bun.serve> | undefined
  /** Active filesystem watchers in `--dev` mode. */
  #watchers: FSWatcher[] = []
  /** Debounce timer for `--dev` rebuilds. */
  #rebuildTimer: ReturnType<typeof setTimeout> | undefined
  /** Monotonic dev build version served on `/__dev/version` so open pages reload on edits. */
  #devVersion = 1
  /** True while a dev rebuild is already running. */
  #rebuilding = false
  /** True if another change arrived while a rebuild was in progress. */
  #rebuildQueued = false

  /** Holds the options; nothing starts until `start`. */
  constructor(options: IConsoleServerOptions) {
    this.#options = options
    this.#relay = new CatalogRelay(options.service, options.appClient)
  }

  /** Bundles the client entrypoint and compiles `/app.css` from shadcn + generated + app CSS. */
  async #buildAssets(): Promise<void> {
    /** Bundler result; a thrown build error carries the logs on `errors` as well. */
    let result: Awaited<ReturnType<typeof Bun.build>>
    try {
      result = await Bun.build({
        entrypoints: [this.#options.entry ?? DEFAULT_ENTRY],
        target: 'browser',
        format: 'esm',
        define: { 'process.env.NODE_ENV': '"production"' }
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
    if (!result.success)
      throw withCode(
        new AggregateError(result.logs, ConsoleServerText.bundleFailed),
        PartConsoleErrorCode.bundleFailed
      )
    this.#bundle = result.outputs[0]
    /**
     * Compiled Tailwind v4 + normative `.ts-*` stylesheet from
     * `@migaia/part-plugin-shadcn/theme.css`.
     */
    const consoleDir = join(dirname(fileURLToPath(import.meta.url)), '..')
    const shadcnRoot = dirname(dirname(SHADCN_THEME_CSS_PATH))
    const shadcnCss = existsSync(SHADCN_THEME_CSS_PATH)
      ? await compileProjectTailwindCss({
          roots: [
            join(consoleDir, 'metadata'),
            join(consoleDir, 'src', 'generated'),
            join(shadcnRoot, 'src', 'ui'),
            join(shadcnRoot, 'src', 'parts'),
            join(shadcnRoot, 'src', 'tianshu')
          ],
          baseCss: readFileSync(SHADCN_THEME_CSS_PATH, 'utf8'),
          baseDir: dirname(SHADCN_THEME_CSS_PATH),
          resolveFrom: join(shadcnRoot, 'package.json')
        })
      : ''
    /** Generated `defineTheme` tokens CSS from `metadata/themes/tianshu.ts`. */
    const themeCss = existsSync(GENERATED_THEME_CSS_PATH)
      ? readFileSync(GENERATED_THEME_CSS_PATH, 'utf8').replace(
          /(?<!:root)\[data-theme=/g,
          ':root[data-theme='
        )
      : ''
    this.#css = `${shadcnCss}\n${themeCss}`
  }

  /** Schedules a debounced dev-mode codegen + bundle rebuild when source files change. */
  #scheduleDevRebuild(metadataChanged: boolean): void {
    if (this.#rebuildTimer !== undefined) clearTimeout(this.#rebuildTimer)
    this.#rebuildTimer = setTimeout(() => {
      this.#rebuildTimer = undefined
      void this.#runDevRebuild(metadataChanged)
    }, 180)
  }

  /** Re-emits metadata (when needed), rebuilds browser assets, and bumps `#devVersion`. */
  async #runDevRebuild(metadataChanged: boolean): Promise<void> {
    if (this.#rebuilding) {
      this.#rebuildQueued = true
      return
    }
    this.#rebuilding = true
    try {
      if (metadataChanged) await emitConsoleMetadata()
      await this.#buildAssets()
      this.#devVersion += 1
    } catch (error) {
      console.error('part-console: dev rebuild failed:', (error as Error).message)
    } finally {
      this.#rebuilding = false
      if (this.#rebuildQueued) {
        this.#rebuildQueued = false
        this.#scheduleDevRebuild(false)
      }
    }
  }

  /** Attaches recursive watchers on `metadata/` and `src/client/` when `--dev` is enabled. */
  #startDevWatchers(): void {
    if (!this.#options.dev || this.#options.entry !== undefined) return
    const targets: readonly { readonly dir: string; readonly isMetadata: boolean }[] = [
      { dir: CONSOLE_METADATA_DIR, isMetadata: true },
      { dir: CONSOLE_CLIENT_DIR, isMetadata: false }
    ]
    for (const target of targets) {
      if (!existsSync(target.dir)) continue
      try {
        const watcher = watch(target.dir, { recursive: true }, (_event, filename) => {
          if (typeof filename === 'string' && filename.includes('.generated')) return
          this.#scheduleDevRebuild(target.isMetadata)
        })
        this.#watchers.push(watcher)
      } catch {
        /* ignore platform watcher limits */
      }
    }
  }

  /**
   * Builds the page bundle once, then listens on `127.0.0.1:port`; returns the page URL. A failed
   * build throws an `AggregateError` coded `CONSOLE_BUNDLE_FAILED` (bundler logs on `errors`)
   * before any port is taken; a failed listen throws the native error unchanged.
   */
  async start(port: number): Promise<string> {
    await this.#buildAssets()
    this.#server = Bun.serve({
      hostname: '127.0.0.1',
      port,
      idleTimeout: 0,
      fetch: (request, server) => this.#respond(request, server.requestIP(request)?.address ?? '')
    })
    this.#startDevWatchers()
    return `http://127.0.0.1:${this.#server.port}/`
  }

  /** Stops accepting connections, closes dev watchers, and aborts every forward in flight. */
  async stop(): Promise<void> {
    if (this.#rebuildTimer !== undefined) {
      clearTimeout(this.#rebuildTimer)
      this.#rebuildTimer = undefined
    }
    for (const watcher of this.#watchers.splice(0)) watcher.close()
    /** Server to stop. */
    const server = this.#server
    if (server === undefined) return
    this.#server = undefined
    this.#stopping.abort()
    await server.stop(true)
  }

  /** Routes one request: page (root or SPA history route), bundle, `/api` relay, or an empty 404. */
  async #respond(request: Request, address: string): Promise<Response> {
    /** Request path. */
    const path = new URL(request.url).pathname
    if (path === '/dev/gallery' && !this.#options.dev) {
      return new Response(null, { status: 404 })
    }
    if (this.#options.dev && path === DEV_VERSION_PATH && request.method === 'GET')
      return new Response(JSON.stringify({ version: this.#devVersion }), {
        headers: { 'content-type': 'application/json', 'cache-control': 'no-store' }
      })
    if (path === APP_PATH && request.method === 'GET')
      return new Response(this.#bundle, {
        headers: {
          'content-type': 'text/javascript',
          'x-content-type-options': 'nosniff',
          ...(this.#options.dev ? { 'cache-control': 'no-store' } : {})
        }
      })
    if (path === APP_CSS_PATH && request.method === 'GET')
      return new Response(this.#css, {
        headers: {
          'content-type': 'text/css; charset=utf-8',
          'x-content-type-options': 'nosniff',
          ...(this.#options.dev ? { 'cache-control': 'no-store' } : {})
        }
      })
    if (path === THEME_INIT_PATH && request.method === 'GET')
      return new Response(THEME_INIT_SCRIPT, {
        headers: {
          'content-type': 'text/javascript; charset=utf-8',
          'x-content-type-options': 'nosniff'
        }
      })
    if (path.startsWith(`${API_PREFIX}/`))
      return this.#relay.forward(
        request,
        { address },
        AbortSignal.any([request.signal, this.#stopping.signal])
      )
    /** Last path segment checked for a static file extension. */
    const lastSegment = path.split('/').at(-1) ?? ''
    if (request.method === 'GET' && !lastSegment.includes('.'))
      return new Response(pageHtml({ dev: this.#options.dev }), { headers: PAGE_HEADERS })
    return new Response(null, { status: 404 })
  }
}
