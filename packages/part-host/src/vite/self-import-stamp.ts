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
 *
 * A version requested late can also be newer than its update. The browser applies updates one at a
 * time and fetches each module only when its turn comes, while Vite serves whatever the file holds
 * then. An update for an older page can thus deliver a newer page, ahead of the updates the newer
 * page depends on (a message catalog with its new keys). The host therefore keeps the code each
 * pushed update stood for, and the HMR client's request for that update's timestamp gets that code.
 * Only the HMR client's requests mean one exact version: Vite's timestamp otherwise only busts the
 * cache, and an importer cached across updates (`wiring.ts` importing a catalog it accepts) still
 * names an old timestamp after a reload and must get the current module.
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

/** Path of Vite's HMR client module, the referrer of every hot update fetch. */
const HMR_CLIENT_PATH = '/@vite/client'

/**
 * Versions kept per module. A browser that falls further behind than this many updates of one
 * module gets the module's current code for the older ones, as Vite serves it.
 */
const VERSIONS_PER_MODULE = 8

/** Code of the recent hot versions of pushed modules, by module URL and hot timestamp. */
export class HotVersions {
  /** Code by hot timestamp, by module URL (without query and without Vite's base). */
  readonly #byUrl = new Map<string, Map<string, string>>()

  /** Keeps `code` as the version of module `url` at hot timestamp `stamp`. */
  record(url: string, stamp: number, code: string): void {
    /** Kept versions of the module, oldest first. */
    let versions = this.#byUrl.get(url)
    if (versions === undefined) {
      versions = new Map()
      this.#byUrl.set(url, versions)
    }
    versions.set(String(stamp), code)
    if (versions.size > VERSIONS_PER_MODULE) {
      versions.delete(versions.keys().next().value as string)
    }
  }

  /**
   * Kept code for request path `path` (with or without Vite's base `base`) at hot timestamp
   * `stamp`; `undefined` when that version was not kept.
   */
  find(path: string, stamp: string, base: string): string | undefined {
    /** Code kept under the path as requested. */
    const kept = this.#byUrl.get(path)?.get(stamp)
    if (kept !== undefined || base.length <= 1 || !path.startsWith(base)) return kept
    return this.#byUrl.get(path.slice(base.length - 1))?.get(stamp)
  }
}

/** True when module `url` is a script, whose versions the host keeps and serves. */
export function isScriptUrl(url: string): boolean {
  return SCRIPT_PATH.test(url)
}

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

/** True when `url` asks for a script module at a hot timestamp. */
function isStampedScript(url: string): boolean {
  /** Path and timestamp of the request. */
  const served = stampOf(url)
  return served !== undefined && SCRIPT_PATH.test(served.path)
}

/**
 * One response for a hot-stamped script. Its `end` replaces the response's own `end`: it sends the
 * kept code of the requested version when there is one, pins the self-import of the body, and
 * corrects `Content-Length` to the new body.
 */
class SelfImportStampResponse {
  /** Response being sent. */
  readonly #res: ServerResponse
  /** Request URL the body was served for. */
  readonly #url: string
  /** The response's original `end`, called with the pinned body. */
  readonly #end: ServerResponse['end']
  /** Kept versions of pushed modules. */
  readonly #versions: HotVersions
  /** Vite's base, which the request path may still carry. */
  readonly #base: string
  /** Whether the HMR client asked for this version, the only case that serves a kept version. */
  readonly #hotFetch: boolean

  /** Ends the response with the pinned body; installed in place of `res.end`. */
  readonly end = (chunk?: unknown, ...rest: unknown[]): ServerResponse => this.#finish(chunk, rest)

  /**
   * Wraps `res`, served for `url` by a server with base `base` keeping `versions`; `hotFetch` tells
   * whether the HMR client sent the request.
   */
  constructor(
    res: ServerResponse,
    url: string,
    versions: HotVersions,
    base: string,
    hotFetch: boolean
  ) {
    this.#res = res
    this.#url = url
    this.#end = res.end
    this.#versions = versions
    this.#base = base
    this.#hotFetch = hotFetch
  }

  /** Kept code of the requested version, when the HMR client asked for one the host kept. */
  #keptCode(): string | undefined {
    /** Path and timestamp of the request. */
    const served = stampOf(this.#url)
    return served === undefined || !this.#hotFetch
      ? undefined
      : this.#versions.find(served.path, served.stamp, this.#base)
  }

  /** Pins a text body's self-import, then ends the response through its original `end`. */
  #finish(chunk: unknown, rest: readonly unknown[]): ServerResponse {
    /** Body as sent, or as pinned. */
    let body = chunk
    if (typeof chunk === 'string' || Buffer.isBuffer(chunk)) {
      /** Body text: the kept version, else what Vite serves now. */
      const code = this.#keptCode() ?? String(chunk)
      /** Body with the self-import pinned. */
      const pinned = pinSelfImportStamp(code, this.#url)
      if (pinned !== String(chunk)) {
        body = pinned
        if (!this.#res.headersSent) {
          this.#res.setHeader('Content-Length', String(Buffer.byteLength(pinned)))
        }
      }
    }
    return Reflect.apply(this.#end, this.#res, [body, ...rest]) as ServerResponse
  }
}

/** True when Vite's HMR client sent `req`, fetching a hot update. */
function isHotFetch(req: IncomingMessage): boolean {
  /** Page or module that made the request. */
  const referer = req.headers?.referer
  if (typeof referer !== 'string') return false
  /** Referrer path, without query. */
  const path = referer.split('?')[0]!
  return path.endsWith(HMR_CLIENT_PATH)
}

/**
 * Registers on `server` the middleware that routes the response of every hot-stamped script through
 * `SelfImportStampResponse`, serving the versions in `versions`. Register it in `configureServer`
 * itself, so it runs before Vite's own transform middleware sends the module.
 */
export function attachSelfImportStampMiddleware(
  server: IViteDevServerLike,
  versions: HotVersions
): void {
  /** Vite's base. */
  const base = server.config.base ?? '/'
  server.middlewares.use((req: IncomingMessage, res: ServerResponse, next: () => void) => {
    if (req.url !== undefined && isStampedScript(req.url)) {
      res.end = new SelfImportStampResponse(res, req.url, versions, base, isHotFetch(req)).end
    }
    next()
  })
}
