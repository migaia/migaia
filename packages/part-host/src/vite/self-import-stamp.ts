/**
 * Keeps a hot-updated module's self-import on the version being served.
 *
 * React Fast Refresh makes every module import itself (`import * as __vite_react_currentExports
 * from "<own url>"`) to read its own exports. Vite stamps that import with the module's newest hot
 * timestamp instead of the timestamp of the request it is serving. When a generated page is
 * rewritten while the browser still fetches an older version, that older version therefore imports
 * the newer one: the newer one runs first, the older one last, and the older components are what
 * Fast Refresh keeps, so the preview stays on a page that is no longer on disk. Pinning the
 * self-import to the request's own timestamp keeps each version self-contained, so versions run in
 * the order their updates arrive and the last one shown is the newest.
 */
import type { IncomingMessage, ServerResponse } from 'node:http'
import type { IViteDevServerLike } from './spa.ts'

/**
 * Quoted import specifier whose whole query is one hot timestamp (`"<path>?t=<digits>"`). Captures
 * the quote, the path and the timestamp. Vite writes the self-import in exactly this form.
 */
const STAMPED_SPECIFIER = /(["'])([^"'?\s]+)\?t=(\d+)\1/g

/** Script module path (`.js`, `.mjs`, `.cjs`, `.ts`, `.mts`, `.cts`, `.jsx`, `.tsx`). */
const SCRIPT_PATH = /\.[cm]?[jt]sx?$/

/** Splits `url` into its path and its hot timestamp; `undefined` when it carries none. */
function stampOf(url: string): { readonly path: string; readonly stamp: string } | undefined {
  /** Start of the query string. */
  const query = url.indexOf('?')
  if (query < 0) return undefined
  /** Hot timestamp the browser asked for. */
  const stamp = new URLSearchParams(url.slice(query + 1)).get('t')
  return stamp === null ? undefined : { path: url.slice(0, query), stamp }
}

/**
 * Returns `code`, the module served for `requestUrl`, with its self-import stamped with the
 * request's own hot timestamp. `requestUrl` may still carry Vite's base or already have it removed.
 * Imports of other modules, and requests without a hot timestamp, are left unchanged.
 */
export function pinSelfImportStamp(code: string, requestUrl: string): string {
  /** Path and timestamp of the served version. */
  const served = stampOf(requestUrl)
  if (served === undefined) return code
  return code.replace(STAMPED_SPECIFIER, (match: string, quote: string, path: string) =>
    path.endsWith(served.path) ? `${quote}${path}?t=${served.stamp}${quote}` : match
  )
}

/** True when module path `url` (without query) is a script. */
export function isScriptUrl(url: string): boolean {
  return SCRIPT_PATH.test(url)
}

/** True when `url` asks for a script module at a hot timestamp. */
function isStampedScript(url: string): boolean {
  /** Path and timestamp of the request. */
  const served = stampOf(url)
  return served !== undefined && isScriptUrl(served.path)
}

/**
 * One response for a hot-stamped script. Its `end` replaces the response's own `end` and pins the
 * self-import of the body before it is sent, correcting `Content-Length` to the new body.
 */
class SelfImportStampResponse {
  /** Response being sent. */
  readonly #res: ServerResponse
  /** Request URL the body was served for. */
  readonly #url: string
  /** The response's original `end`, called with the pinned body. */
  readonly #end: ServerResponse['end']

  /** Ends the response with the pinned body; installed in place of `res.end`. */
  readonly end = (chunk?: unknown, ...rest: unknown[]): ServerResponse => this.#finish(chunk, rest)

  /** Wraps `res`, served for `url`. */
  constructor(res: ServerResponse, url: string) {
    this.#res = res
    this.#url = url
    this.#end = res.end
  }

  /** Pins a text body's self-import, then ends the response through its original `end`. */
  #finish(chunk: unknown, rest: readonly unknown[]): ServerResponse {
    /** Body as sent, or as pinned. */
    let body = chunk
    if (typeof chunk === 'string' || Buffer.isBuffer(chunk)) {
      /** Body text. */
      const code = String(chunk)
      /** Body with the self-import pinned. */
      const pinned = pinSelfImportStamp(code, this.#url)
      if (pinned !== code) {
        body = pinned
        if (!this.#res.headersSent) {
          this.#res.setHeader('Content-Length', String(Buffer.byteLength(pinned)))
        }
      }
    }
    return Reflect.apply(this.#end, this.#res, [body, ...rest]) as ServerResponse
  }
}

/** Dev middleware: routes the response of every hot-stamped script through the self-import pin. */
function stampSelfImport(req: IncomingMessage, res: ServerResponse, next: () => void): void {
  /** Requested URL. */
  const url = req.url
  if (url !== undefined && isStampedScript(url)) {
    res.end = new SelfImportStampResponse(res, url).end
  }
  next()
}

/**
 * Registers the self-import pin on `server`. Register it in `configureServer` itself, so it runs
 * before Vite's own transform middleware sends the module.
 */
export function attachSelfImportStampMiddleware(server: IViteDevServerLike): void {
  server.middlewares.use(stampSelfImport)
}
