/**
 * Programmatic Vite dev server for `partom dev` (`@migaia/partom-cli`).
 *
 * Launches a real Vite server with `@migaia/part-host/vite` `partCodegen` (including Tailwind v4,
 * `/__part/state`, `/__part/edit`, `/__part/page`, `/__part/projects`), serves live `GET
 * /__part/graph`, synthesizes a virtual `index.html` when the project directory has none, waits
 * until `GET /__part/graph` answers HTTP 200, and returns the bound origin and stop handle.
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
import type { AddressInfo } from 'node:net'
import { tmpdir } from 'node:os'
import { basename, join, resolve } from 'node:path'
import { buildGraph, scanProject } from '@migaia/part-host'
import { partCodegen, sendJson, type IDevMiddlewareHook } from '@migaia/part-host/vite'
import { reactTarget } from '@migaia/part-plugin-react'
import { createServer, type PluginOption, type ViteDevServer } from 'vite'

/** Options for `startLocalProjectDevServer`. */
export type ILocalDevServerOptions = {
  readonly projectDir: string
  readonly port?: number
  readonly host?: string
  readonly outDir?: string
  readonly org?: string
  readonly projectId?: string
}

/** Running programmatic Vite dev server handle. */
export type IRunningLocalDevServer = {
  readonly origin: string
  readonly port: number
  readonly projectId: string
  readonly server: ViteDevServer
  readonly close: () => Promise<void>
}

/** Reads `{ org, project }` from `part.project.json` when present, falling back to folder name. */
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
    } catch {
      /* Ignore unreadable manifest and use fallback slug. */
    }
  }
  return { org, project: project || 'app' }
}

/** Polls `<origin>/__part/graph` until it answers HTTP 200 or throws after `timeoutMs`. */
async function waitForGraphReady(origin: string, timeoutMs = 15_000): Promise<void> {
  const deadline = Date.now() + timeoutMs
  let lastStatus = 0
  let lastError = ''
  while (Date.now() < deadline) {
    try {
      const res = await fetch(`${origin}/__part/graph`, {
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
  throw new Error(
    `Local Vite dev server at ${origin}/__part/graph did not become ready within ${timeoutMs}ms (status=${lastStatus}, error=${lastError})`
  )
}

/**
 * Starts a real Vite dev server for `options.projectDir` with `partCodegen()`, waits until `GET
 * /__part/graph` returns HTTP 200, and returns its bound origin and `close()` handle.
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

  /** Version counter incremented on each live `/__part/graph` read so disk edits are immediate. */
  let scanSeq = 0
  /** Middleware serving live `GET /__part/graph` directly from `scanProject` + `buildGraph`. */
  const graphMiddleware: IDevMiddlewareHook = async (
    req: IncomingMessage,
    res: ServerResponse,
    next: () => void
  ) => {
    const pathname = (req.url ?? '/').split('?')[0] ?? '/'
    if (req.method === 'GET' && pathname === '/__part/graph') {
      try {
        scanSeq += 1
        const scanned = await scanProject(absProjectDir, `local-${scanSeq}`)
        const graph = buildGraph(scanned)
        sendJson(res, 200, {
          ok: true,
          project: fullProjectId,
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

  const codegenPlugins = partCodegen({
    projectsRoot,
    outDir,
    target: reactTarget,
    defaultProject: fullProjectId,
    middleware: graphMiddleware
  })

  const server = await createServer({
    root: viteRoot,
    configFile: false,
    logLevel: 'silent',
    server: {
      host,
      port: requestedPort,
      strictPort: requestedPort !== 0,
      fs: { allow: [absProjectDir, bridgeRoot, process.cwd()] }
    },
    plugins: [...(codegenPlugins as unknown as PluginOption[])]
  })

  await server.listen()
  const address = server.httpServer?.address() as AddressInfo | null
  const boundPort = address?.port ?? requestedPort
  const origin = `http://${host}:${boundPort}`

  try {
    await waitForGraphReady(origin)
  } catch (error) {
    await server.close().catch(() => undefined)
    rmSync(bridgeRoot, { recursive: true, force: true })
    throw error
  }

  return {
    origin,
    port: boundPort,
    projectId: fullProjectId,
    server,
    close: async () => {
      await server.close()
      rmSync(bridgeRoot, { recursive: true, force: true })
    }
  }
}
