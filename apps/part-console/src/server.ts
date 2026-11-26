/**
 * `ConsoleServer`: the stateless 5176 server. It does three things only: returns the page and its
 * bundle, forwards the `/api` whitelist to the catalog through `CatalogRelay`, and swaps the
 * catalog's session for the console's own cookie. It holds the start options, the bundle and the
 * HTTP server; sessions live only in the cookie and in the catalog.
 */
import { existsSync, readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { ERROR_SOURCE, PartConsoleErrorCode } from './error-code.ts'
import { CatalogRelay } from './relay.ts'
import {
  API_PREFIX,
  APP_CSS_PATH,
  APP_PATH,
  ConsoleServerText,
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

/** Console stylesheet loaded by `ConsoleServer` for `/app.css`. */
const CONSOLE_CSS_PATH = join(dirname(fileURLToPath(import.meta.url)), 'client', 'console.css')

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

  /** Holds the options; nothing starts until `start`. */
  constructor(options: IConsoleServerOptions) {
    this.#options = options
    this.#relay = new CatalogRelay(options.service, options.appClient)
  }

  /**
   * Builds the page bundle once, then listens on `127.0.0.1:port`; returns the page URL. A failed
   * build throws an `AggregateError` coded `CONSOLE_BUNDLE_FAILED` (bundler logs on `errors`)
   * before any port is taken; a failed listen throws the native error unchanged.
   */
  async start(port: number): Promise<string> {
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
    this.#css = existsSync(CONSOLE_CSS_PATH) ? readFileSync(CONSOLE_CSS_PATH, 'utf8') : ''
    this.#server = Bun.serve({
      hostname: '127.0.0.1',
      port,
      idleTimeout: 0,
      fetch: (request, server) => this.#respond(request, server.requestIP(request)?.address ?? '')
    })
    return `http://127.0.0.1:${this.#server.port}/`
  }

  /** Stops accepting connections and aborts every forward in flight; later calls do nothing. */
  async stop(): Promise<void> {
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
    if (path === APP_PATH && request.method === 'GET')
      return new Response(this.#bundle, {
        headers: { 'content-type': 'text/javascript', 'x-content-type-options': 'nosniff' }
      })
    if (path === APP_CSS_PATH && request.method === 'GET')
      return new Response(this.#css, {
        headers: { 'content-type': 'text/css; charset=utf-8', 'x-content-type-options': 'nosniff' }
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
