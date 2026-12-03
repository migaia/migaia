/**
 * Programmatic Vite dev server for `partom dev` (`@migaia/partom-cli`).
 *
 * Launches a real Vite server with `@migaia/part-host/vite` `partCodegen` (Tailwind v4 +
 * `/__part/state`, `/__part/edit`, `/__part/page`, `/__part/projects`), resolves React and
 * workspace packages from the project or CLI installation (never from an empty temp directory),
 * serves constant-time `GET /__part/health` with explicit CORS allowlist and live `GET
 * /__part/graph`, synthesizes a virtual `index.html` when the project directory has none, waits
 * until `GET /__part/health` answers HTTP 200, and returns the bound origin and stop handle.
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
import type { IncomingMessage, ServerResponse } from 'node:http'
import { tmpdir } from 'node:os'
import { basename, dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { buildGraph, scanProject } from '@migaia/part-host'
import {
  sendJson,
  startProjectViteDevServer,
  type IRunningProjectViteDevServer,
  type IViteDevServerHandle
} from '@migaia/part-host/vite'
import { reactTarget } from '@migaia/part-plugin-react'
import { PartCliErrorCode } from '../error-code.ts'
import { createPartCliError, PartCliText } from '../errors.ts'
import { resolveWorkspaceCorsOrigins } from '../sync/workspace-config.ts'

/** Package directory of `@migaia/partom-cli` used to resolve React & platform plugins. */
const CLI_PACKAGE_DIR = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..')
/** Monorepo root directory (for `server.fs.allow` when running inside the workspace). */
const REPO_ROOT_DIR = resolve(CLI_PACKAGE_DIR, '..', '..')

/** Options for `startLocalProjectDevServer`. */
export type ILocalDevServerOptions = {
  readonly projectDir: string
  readonly port?: number
  readonly host?: string
  readonly outDir?: string
  readonly org?: string
  readonly projectId?: string
  readonly allowedOrigins?: readonly string[]
}

/** Running programmatic Vite dev server handle. */
export type IRunningLocalDevServer = {
  readonly origin: string
  readonly port: number
  readonly projectId: string
  readonly server: IViteDevServerHandle
  readonly close: () => Promise<void>
}

/** Reads `{ org, project }` from `part.project.json` when present, reporting any parse errors. */
function resolveProjectSlug(
  projectDir: string,
  explicitOrg?: string,
  explicitProject?: string
): { readonly org: string; readonly project: string } {
  let org = explicitOrg ?? 'local'
  let project =
    explicitProject ??
    basename(projectDir)
      .replace(/[^a-z0-9-]/gi, '-')
      .toLowerCase()
  const manifestPath = join(projectDir, 'part.project.json')
  if (existsSync(manifestPath)) {
    try {
      const parsed = JSON.parse(readFileSync(manifestPath, 'utf8')) as {
        readonly org?: string
        readonly workspace?: string
        readonly project?: string
      }
      if (explicitOrg === undefined && typeof parsed.workspace === 'string' && parsed.workspace) {
        org = parsed.workspace
      } else if (explicitOrg === undefined && typeof parsed.org === 'string' && parsed.org) {
        org = parsed.org
      }
      if (explicitProject === undefined && typeof parsed.project === 'string' && parsed.project) {
        project = parsed.project
      }
    } catch (error) {
      console.error(
        JSON.stringify({
          ok: false,
          stage: 'manifest-parse',
          path: manifestPath,
          error: error instanceof Error ? error.message : String(error)
        })
      )
    }
  }
  return { org, project: project || 'app' }
}

/** Reads the last synced revision from `.partom-sync/state.json` in O(1), returning 0 if absent. */
function readCachedSyncRev(projectDir: string): number {
  const statePath = join(projectDir, '.partom-sync', 'state.json')
  if (!existsSync(statePath)) return 0
  try {
    const parsed = JSON.parse(readFileSync(statePath, 'utf8')) as { readonly rev?: unknown }
    return typeof parsed.rev === 'number' ? parsed.rev : 0
  } catch {
    return 0
  }
}

/** Named middleware handling constant-time `/__part/health` (with CORS) and live `/__part/graph`. */
class LocalDevMiddleware {
  /** Absolute path to the local project directory. */
  readonly #projectDir: string
  /** Canonical `<org>/<project>` identifier. */
  readonly #fullProjectId: string
  /** Origins allowed to read `/__part/health` via browser CORS. */
  readonly #allowedOrigins: ReadonlySet<string>
  /** Monotonic scan sequence counter for live `/__part/graph` cache busting. */
  #scanSeq = 0

  /** Creates middleware bound to one local project directory. */
  constructor(projectDir: string, fullProjectId: string, allowedOrigins: readonly string[]) {
    this.#projectDir = projectDir
    this.#fullProjectId = fullProjectId
    this.#allowedOrigins = new Set(allowedOrigins)
  }

  /** Applies CORS headers when the request's `Origin` is on the configured console/editor allowlist. */
  #applyCors(req: IncomingMessage, res: ServerResponse): void {
    const origin = req.headers.origin
    if (typeof origin === 'string' && this.#allowedOrigins.has(origin)) {
      res.setHeader('access-control-allow-origin', origin)
      res.setHeader('vary', 'Origin')
      res.setHeader('access-control-allow-methods', 'GET, POST, PUT, DELETE, OPTIONS')
      res.setHeader('access-control-allow-headers', 'content-type, authorization')
    }
  }

  /**
   * Applies configured CORS headers to ALL `/__part/*` routes (so the Editor browser can call
   * `/__part/*` directly without a server-side proxy), handles `OPTIONS` preflight, serves
   * constant-time `/__part/health` and live `/__part/graph`, and delegates remaining `/__part/*`
   * routes to `partCodegen`.
   */
  async handle(req: IncomingMessage, res: ServerResponse, next: () => void): Promise<void> {
    const pathname = (req.url ?? '/').split('?')[0] ?? '/'
    if (pathname.startsWith('/__part/')) {
      this.#applyCors(req, res)
      if (req.method === 'OPTIONS') {
        res.statusCode = 204
        res.end()
        return
      }
    }
    if (pathname === '/__part/health' && req.method === 'GET') {
      sendJson(res, 200, {
        ok: true,
        projectId: this.#fullProjectId,
        rev: readCachedSyncRev(this.#projectDir)
      })
      return
    }
    if (req.method === 'GET' && pathname === '/__part/graph') {
      try {
        this.#scanSeq += 1
        const scanned = await scanProject(this.#projectDir)
        const graph = buildGraph(scanned)
        sendJson(res, 200, {
          ok: true,
          project: this.#fullProjectId,
          seq: this.#scanSeq,
          graph,
          pages: scanned.pages.map((p) => ({ id: p.id, route: p.route }))
        })
      } catch (error) {
        sendJson(res, 500, {
          ok: false,
          error: error instanceof Error ? error.message : String(error)
        })
      }
      return
    }
    next()
  }
}

/** Polls `<origin>/__part/health` until it answers HTTP 200 or throws a coded CLI error. */
async function waitForHealthReady(origin: string, timeoutMs = 15_000): Promise<void> {
  const deadline = Date.now() + timeoutMs
  let lastStatus = 0
  let lastError = ''
  while (Date.now() < deadline) {
    try {
      const res = await fetch(`${origin}/__part/health`, {
        method: 'GET',
        signal: AbortSignal.timeout(1_000)
      })
      if (res.ok) return
      lastStatus = res.status
    } catch (error) {
      lastError = error instanceof Error ? error.message : String(error)
    }
    await new Promise((r) => setTimeout(r, 80))
  }
  throw createPartCliError(
    PartCliErrorCode.devServerStartFailed,
    PartCliText.devServerStartFailed(
      origin,
      `/__part/health did not become ready within ${timeoutMs}ms (status=${lastStatus}, error=${lastError})`
    )
  )
}

/**
 * Rolls back a failed `partom dev` start: closes the dev server when it was started, then removes
 * the bridge workspace. A close failure is reported and never replaces the start failure the caller
 * rethrows.
 */
async function rollbackLocalDevServer(
  running: IRunningProjectViteDevServer | undefined,
  bridgeRoot: string
): Promise<void> {
  if (running !== undefined) {
    try {
      await running.close()
    } catch (closeError) {
      console.error(
        JSON.stringify({
          ok: false,
          stage: 'dev-server-rollback',
          error: closeError instanceof Error ? closeError.message : String(closeError)
        })
      )
    }
  }
  rmSync(bridgeRoot, { recursive: true, force: true })
}

/**
 * Starts a real Vite dev server for `options.projectDir` via `@migaia/part-host/vite`
 * `startProjectViteDevServer`, waits until `GET /__part/health` returns HTTP 200, and returns its
 * bound origin and `close()` handle.
 */
export async function startLocalProjectDevServer(
  options: ILocalDevServerOptions
): Promise<IRunningLocalDevServer> {
  const absProjectDir = realpathSync(resolve(options.projectDir))
  const host = options.host ?? '127.0.0.1'
  const requestedPort = options.port ?? 0
  const { org, project } = resolveProjectSlug(absProjectDir, options.org, options.projectId)
  const fullProjectId = `${org}/${project}`

  /** Temporary bridge workspace exposing `<bridge>/projects/<org>/<project> -> absProjectDir`. */
  const bridgeRoot = realpathSync(mkdtempSync(join(tmpdir(), 'partom-vite-dev-')))
  const projectsRoot = join(bridgeRoot, 'projects')
  const orgDir = join(projectsRoot, org)
  const linkedProjectDir = join(orgDir, project)
  const outDir = options.outDir ? resolve(options.outDir) : join(bridgeRoot, '.generated')
  mkdirSync(orgDir, { recursive: true })
  symlinkSync(absProjectDir, linkedProjectDir, 'dir')

  /**
   * Symlink project/editor/CLI `node_modules` into `bridgeRoot` so Vite pre-bundles React & plugins
   * cleanly.
   */
  const editorNodeModules = join(REPO_ROOT_DIR, 'apps', 'part-editor', 'node_modules')
  const cliNodeModules = join(CLI_PACKAGE_DIR, 'node_modules')
  const sourceNodeModules = existsSync(join(absProjectDir, 'node_modules'))
    ? join(absProjectDir, 'node_modules')
    : existsSync(editorNodeModules)
      ? editorNodeModules
      : cliNodeModules
  const bridgeNodeModules = join(bridgeRoot, 'node_modules')
  if (existsSync(sourceNodeModules) && !existsSync(bridgeNodeModules)) {
    symlinkSync(sourceNodeModules, bridgeNodeModules, 'dir')
  }

  /** Synthesize a virtual `index.html` + entry module in `bridgeRoot` when project has none. */
  const hasOwnHtml = existsSync(join(absProjectDir, 'index.html'))
  const viteRoot = hasOwnHtml ? absProjectDir : bridgeRoot
  if (!hasOwnHtml) {
    const entryPath = join(bridgeRoot, '_partom_entry.tsx')
    writeFileSync(
      entryPath,
      [
        "import { createRoot } from 'react-dom/client'",
        `import { App } from './.generated/${org}/${project}/app.tsx'`,
        "const root = document.getElementById('app')",
        'if (root) createRoot(root).render(<App />)',
        ''
      ].join('\n'),
      'utf8'
    )
    writeFileSync(
      join(bridgeRoot, 'index.html'),
      `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${project}</title></head><body><div id="app"></div><script type="module" src="/_partom_entry.tsx"></script></body></html>\n`,
      'utf8'
    )
  }

  const allowedOrigins =
    options.allowedOrigins !== undefined
      ? options.allowedOrigins
      : await resolveWorkspaceCorsOrigins(absProjectDir)
  const devMiddleware = new LocalDevMiddleware(absProjectDir, fullProjectId, allowedOrigins)
  /** Running shared Vite dev server from `@migaia/part-host/vite` (set once it has started). */
  let running: IRunningProjectViteDevServer | undefined
  try {
    running = await startProjectViteDevServer({
      projectsRoot,
      outDir,
      viteRoot,
      target: reactTarget,
      defaultProject: fullProjectId,
      projectDir: absProjectDir,
      host,
      port: requestedPort,
      fsAllow: [absProjectDir, bridgeRoot, CLI_PACKAGE_DIR, REPO_ROOT_DIR, process.cwd()],
      resolveAnchors: [join(CLI_PACKAGE_DIR, 'package.json')],
      middleware: (req, res, next) => devMiddleware.handle(req, res, next)
    })
    await waitForHealthReady(running.origin)
  } catch (error) {
    await rollbackLocalDevServer(running, bridgeRoot)
    throw error
  }
  /** Started and healthy dev server. */
  const started = running

  return {
    origin: started.origin,
    port: started.port,
    projectId: fullProjectId,
    server: started.server,
    close: async () => {
      await started.close()
      rmSync(bridgeRoot, { recursive: true, force: true })
    }
  }
}
