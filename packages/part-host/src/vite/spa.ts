/** Dev-only SPA HTML routing middleware (`@migaia/part-host/vite`). */
import { existsSync, readFileSync } from 'node:fs'
import type { IncomingMessage, ServerResponse } from 'node:http'

/** Minimal structural Vite dev server contract required by dev middlewares. */
export type IViteDevServerLike = {
  readonly config: {
    /** Public base path the dev server serves under (`/` when unset). */
    readonly base?: string
    readonly logger: {
      info(msg: string): void
      error(msg: string): void
    }
  }
  readonly moduleGraph: {
    invalidateAll(): void
    getModulesByFile?(file: string): Iterable<unknown> | undefined
    invalidateModule?(mod: unknown, seen?: Set<unknown>, timestamp?: number, isHmr?: boolean): void
  }
  readonly watcher: {
    add(paths: string | readonly string[]): void
    on(event: string, listener: (file: string) => void): void
  }
  readonly middlewares: {
    use(fn: (req: IncomingMessage, res: ServerResponse, next: () => void) => void): void
  }
  readonly ws?: {
    send(payload: unknown): void
  }
  /** Sends the hot update of one module graph entry to the connected clients. */
  reloadModule?(mod: unknown): Promise<void>
  /** Transforms the module at `url` as the browser would receive it. */
  transformRequest?(url: string): Promise<{ readonly code: string } | null>
  ssrLoadModule(url: string): Promise<Record<string, unknown>>
  transformIndexHtml(url: string, html: string): Promise<string>
}

/** Serves one HTML entry through Vite's `transformIndexHtml` pipeline. */
async function serveTransformedHtml(
  server: IViteDevServerLike,
  url: string,
  filePath: string,
  res: ServerResponse
): Promise<void> {
  /** Raw HTML file contents from disk. */
  const raw = readFileSync(filePath, 'utf8')
  /** Vite-transformed HTML with HMR client injected. */
  const html = await server.transformIndexHtml(url, raw)
  res.statusCode = 200
  res.setHeader('content-type', 'text/html; charset=utf-8')
  res.end(html)
}

/** Matches a pathname against configured prefix -> HTML file entries. */
function resolveHtmlRoute(
  routes: Readonly<Record<string, string>>,
  pathname: string
): string | undefined {
  for (const [prefix, filePath] of Object.entries(routes)) {
    if (pathname === prefix || pathname.startsWith(`${prefix}/`)) return filePath
  }
  return undefined
}

/** Attaches dev-only SPA HTML middlewares for every configured `prefix -> htmlFile` route. */
export function attachDevHtmlMiddleware(
  server: IViteDevServerLike,
  htmlRoutes: Readonly<Record<string, string>>
): void {
  if (Object.keys(htmlRoutes).length === 0) return
  server.middlewares.use((req: IncomingMessage, res: ServerResponse, next: () => void) => {
    if (req.method !== 'GET' && req.method !== 'HEAD') return next()
    /** Parsed pathname without query parameters. */
    const pathname = new URL(req.url ?? '/', 'http://localhost').pathname
    /** Skip asset/module requests that have a file extension (except `.html`). */
    if (/\.[a-z0-9]+$/i.test(pathname) && !pathname.endsWith('.html')) return next()
    /** Matched HTML file path for `pathname`. */
    const target = resolveHtmlRoute(htmlRoutes, pathname)
    if (target === undefined || !existsSync(target)) return next()
    void serveTransformedHtml(server, req.url ?? pathname, target, res)
  })
}
