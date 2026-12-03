/**
 * Shared programmatic Vite dev server runner and bounded LRU pool (`@migaia/part-host/vite`).
 * Serves as the single dev pipeline for both `partom dev` and editor cloud preview workspaces,
 * wiring `partCodegen` (React Fast Refresh + Tailwind v4 HMR) with loopback-only binding,
 * restricted `server.fs.allow`, and configurable HMR proxy settings.
 */
import { createServer as createNetServer } from 'node:net'
import { join } from 'node:path'
import type { IGenerateTarget } from '../emit/kit.ts'
import { createHostError, HostErrorCode } from '../error-code.ts'
import type { IProject } from '../scan.ts'
import { hostErrorText } from '../text.ts'
import {
  partCodegen,
  unregisterActiveViteServer,
  type IDevMiddlewareHook,
  type IPartCodegenController,
  type IPartCodegenSlotSnapshot
} from './plugin.ts'
import {
  buildReactDedupeAliases,
  createWorkspaceDepResolverPlugin,
  loadViteCreateServer,
  type IViteDevServerHandle
} from './resolve.ts'

/** Optional Vite HMR configuration for direct loopback or reverse-proxied WebSocket setups. */
export type IViteHmrOptions = {
  /** Hostname Vite's HMR WebSocket binds to (defaults to `'127.0.0.1'`). */
  readonly host?: string
  /** Server port Vite's HMR WebSocket listens on (defaults to the Vite HTTP port). */
  readonly port?: number
  /** Public client port embedded in `@vite/client` when proxied through another server. */
  readonly clientPort?: number
  /** WebSocket endpoint path (for example `'/__vite_hmr'` when proxied under `/__preview/`). */
  readonly path?: string
  /** WebSocket protocol override (`'ws'` or `'wss'`). */
  readonly protocol?: 'ws' | 'wss'
}

/** Options for `startProjectViteDevServer`. */
export type IProjectViteDevServerOptions = {
  /** Directory containing `<org>/<name>` project roots scanned by `partCodegen`. */
  readonly projectsRoot: string
  /** Output directory for dev-generated files. */
  readonly outDir: string
  /** Vite root directory containing `index.html` and the preview entry module. */
  readonly viteRoot: string
  /** Codegen target (for example `reactTarget` from `@migaia/part-plugin-react`). */
  readonly target: IGenerateTarget
  /** Default `<org>/<project>` identifier. */
  readonly defaultProject: string
  /** Primary project directory used as the first dependency-resolution anchor. */
  readonly projectDir: string
  /** Public base URL prefix (`'/'` for `partom dev`, `'/__preview/'` for editor cloud preview). */
  readonly base?: string
  /** Bind host (defaults to `'127.0.0.1'`). */
  readonly host?: string
  /** Requested TCP port (`0` or omitted allocates an ephemeral free loopback port). */
  readonly port?: number
  /** Explicit directories allowed by Vite's `server.fs.allow`. */
  readonly fsAllow: readonly string[]
  /** Optional Vite HMR configuration override. */
  readonly hmr?: IViteHmrOptions
  /** Optional plugins directory watched by `partCodegen`. */
  readonly pluginsRoot?: string
  /** Optional dev SPA HTML route map. */
  readonly htmlRoutes?: Readonly<Record<string, string>>
  /** Optional custom Connect middleware executed before built-in `/__part/*` routes. */
  readonly middleware?: IDevMiddlewareHook
  /** Optional legacy project normalizer applied before code generation. */
  readonly normalizeProject?: (project: IProject) => IProject
  /** When true, stubs `@migaia/part-plugin-devtools` with no-op exports. */
  readonly devtoolsNoop?: boolean
  /** Optional extra `package.json` anchor paths for `@migaia/*` and React resolution. */
  readonly resolveAnchors?: readonly string[]
  /**
   * Optional isolated Vite pre-bundle cache directory (defaults to `<outDir>/.vite-cache`) so
   * concurrent dev servers never race on a shared `node_modules/.vite`.
   */
  readonly cacheDir?: string
}

/** Running programmatic Vite dev server handle returned by `startProjectViteDevServer`. */
export type IRunningProjectViteDevServer = {
  /** Bound loopback HTTP origin (`http://127.0.0.1:<port>`). */
  readonly origin: string
  /** Bound TCP port. */
  readonly port: number
  /** Default `<org>/<project>` identifier. */
  readonly projectId: string
  /** Underlying Vite dev server instance. */
  readonly server: IViteDevServerHandle
  /** Triggers an immediate incremental codegen refresh for `projectId` (defaults to primary). */
  readonly refresh: (projectId?: string) => Promise<void>
  /** Returns the latest scanned project, graph, and error snapshot for `projectId`. */
  readonly getSlotState: (projectId?: string) => IPartCodegenSlotSnapshot | undefined
  /** Unregisters the server from active plugin loaders and shuts Vite down cleanly. */
  readonly close: () => Promise<void>
}

/** Starts a temporary TCP server on `host:0` and resolves once it is bound. */
function listenNetServer(probe: ReturnType<typeof createNetServer>, host: string): Promise<void> {
  return new Promise((resolveListen, rejectListen) => {
    probe.once('error', rejectListen)
    probe.listen(0, host, resolveListen)
  })
}

/** Closes a temporary TCP server and resolves once its socket is released. */
function closeNetServer(probe: ReturnType<typeof createNetServer>): Promise<void> {
  return new Promise((resolveClose, rejectClose) => {
    probe.close((err) => (err ? rejectClose(err) : resolveClose()))
  })
}

/** Allocates an ephemeral free TCP port on `host` so Vite HTTP and HMR share one known port. */
async function allocateFreePort(host: string): Promise<number> {
  /** Temporary TCP server used solely to reserve an unused port. */
  const probe = createNetServer()
  probe.unref()
  await listenNetServer(probe, host)
  /** Assigned socket address. */
  const addr = probe.address()
  /** Numeric port extracted from `addr`. */
  const port = addr !== null && typeof addr === 'object' ? addr.port : 0
  await closeNetServer(probe)
  return port
}

/** Returns true when `host` is a loopback address (`127.0.0.1`, `localhost`, or `::1`). */
function isLoopbackHost(host: string): boolean {
  return host === '127.0.0.1' || host === 'localhost' || host === '::1' || host === '[::1]'
}

/**
 * Starts a programmatic Vite dev server wired with `partCodegen` (React Fast Refresh + Tailwind v4
 * HMR), shared workspace dependency resolution, React deduplication, and restricted `fs.allow`.
 */
export async function startProjectViteDevServer(
  options: IProjectViteDevServerOptions
): Promise<IRunningProjectViteDevServer> {
  /** Bind host enforced to loopback unless explicitly overridden to another loopback alias. */
  const host = options.host ?? '127.0.0.1'
  if (!isLoopbackHost(host)) {
    throw createHostError(
      HostErrorCode.DEV_SERVER_NON_LOOPBACK_HOST,
      hostErrorText.devServerNonLoopbackHost(host)
    )
  }
  /** Concrete TCP port allocated upfront when caller passed `0` or omitted `port`. */
  const requestedPort = options.port ?? 0
  const boundPort = requestedPort > 0 ? requestedPort : await allocateFreePort(host)
  /** Public URL base path normalized with leading and trailing slash. */
  const rawBase = options.base ?? '/'
  const base = rawBase.endsWith('/') ? rawBase : `${rawBase}/`
  /** Controller captured from `partCodegen`'s `configureServer` hook. */
  let hostController: IPartCodegenController | undefined
  /** Dynamically loaded Vite module. */
  const viteMod = loadViteCreateServer(options.projectDir)
  /** `partCodegen` + React Fast Refresh + Tailwind v4 plugin tuple. */
  const codegenPlugins = partCodegen({
    projectsRoot: options.projectsRoot,
    outDir: options.outDir,
    target: options.target,
    defaultProject: options.defaultProject,
    ...(options.pluginsRoot === undefined ? {} : { pluginsRoot: options.pluginsRoot }),
    ...(options.htmlRoutes === undefined ? {} : { htmlRoutes: options.htmlRoutes }),
    ...(options.middleware === undefined ? {} : { middleware: options.middleware }),
    ...(options.normalizeProject === undefined
      ? {}
      : { normalizeProject: options.normalizeProject }),
    onHostReady: (controller) => {
      hostController = controller
    }
  })
  /** Workspace `@migaia/*` and theme CSS pre-resolver plugin. */
  const depResolver = createWorkspaceDepResolverPlugin({
    projectDir: options.projectDir,
    ...(options.resolveAnchors === undefined ? {} : { resolveAnchors: options.resolveAnchors }),
    ...(options.devtoolsNoop === true ? { devtoolsNoop: true } : {})
  })
  /** Deduplicated React / ReactDOM aliases. */
  const reactAliases = buildReactDedupeAliases(options.projectDir, options.resolveAnchors)
  /** Vite HMR config: omits host/port unless requested so proxied clients inherit `location.host`. */
  const hmrConfig: Record<string, unknown> | boolean =
    options.hmr === undefined
      ? { host, port: boundPort }
      : {
          ...(options.hmr.host === undefined ? {} : { host: options.hmr.host }),
          ...(options.hmr.port === undefined ? {} : { port: options.hmr.port }),
          ...(options.hmr.clientPort === undefined ? {} : { clientPort: options.hmr.clientPort }),
          ...(options.hmr.path === undefined ? {} : { path: options.hmr.path }),
          ...(options.hmr.protocol === undefined ? {} : { protocol: options.hmr.protocol })
        }

  /** Isolated per-server Vite cache directory preventing concurrent `_metadata.json` races. */
  const cacheDir = options.cacheDir ?? join(options.outDir, '.vite-cache')
  /** Deduplicated `server.fs.allow` roots including generated output and isolated Vite cache. */
  const fsAllow = [...new Set([...options.fsAllow, options.outDir, cacheDir])]

  /** Created Vite dev server instance. */
  const server = await viteMod.createServer({
    root: options.viteRoot,
    base,
    cacheDir,
    configFile: false,
    logLevel: 'silent',
    resolve: {
      dedupe: ['react', 'react-dom'],
      alias: reactAliases
    },
    optimizeDeps: {
      include: [
        'react',
        'react-dom',
        'react-dom/client',
        'react/jsx-runtime',
        'react/jsx-dev-runtime'
      ]
    },
    server: {
      host,
      port: boundPort,
      strictPort: true,
      cors: false,
      hmr: hmrConfig,
      fs: {
        strict: true,
        allow: fsAllow
      }
    },
    plugins: [depResolver, ...codegenPlugins]
  })

  try {
    await server.listen()
  } catch (error) {
    unregisterActiveViteServer(server)
    await server.close().catch((closeErr) => {
      console.error('part-host: failed to close Vite dev server after listen error:', closeErr)
    })
    throw error
  }

  /** Actual listening address reported by Node's HTTP server. */
  const addr = server.httpServer?.address()
  /** Final numeric listening port. */
  const listeningPort =
    addr !== null && addr !== undefined && typeof addr === 'object' ? addr.port : boundPort
  /** Bound loopback HTTP origin. */
  const origin = `http://${host}:${listeningPort}`

  return {
    origin,
    port: listeningPort,
    projectId: options.defaultProject,
    server,
    refresh: async (projectId?: string) => {
      await hostController?.refreshSlot(projectId ?? options.defaultProject)
    },
    getSlotState: (projectId?: string) =>
      hostController?.getSlotState(projectId ?? options.defaultProject),
    close: async () => {
      unregisterActiveViteServer(server)
      await server.close()
    }
  }
}

/** Contract implemented by any closable Vite slot managed inside `ViteDevServerPool`. */
export type IClosableViteSlot = {
  readonly close: () => Promise<void>
}

/** Configuration options for `ViteDevServerPool`. */
export type IViteDevServerPoolOptions = {
  /** Maximum concurrent active slots kept open (defaults to 4). */
  readonly maxSlots?: number
  /** Idle duration in milliseconds after which `sweepIdle()` closes a slot (defaults to 600_000). */
  readonly idleMs?: number
}

/** Internal record pairing a pooled slot with its last access timestamp. */
type IPooledSlotEntry<T extends IClosableViteSlot> = {
  readonly value: T
  lastAccessAt: number
}

/**
 * Bounded O(1) LRU pool for concurrent Vite dev server slots with idle eviction and clean shutdown.
 * Uses `Map` insertion order so access touch and oldest-slot eviction stay O(1).
 */
export class ViteDevServerPool<T extends IClosableViteSlot> {
  /** Maximum concurrent slots allowed before evicting the least-recently-used slot. */
  readonly #maxSlots: number
  /** Idle expiration threshold in milliseconds. */
  readonly #idleMs: number
  /** Active slots ordered from least-recently-used (first) to most-recently-used (last). */
  readonly #entries = new Map<string, IPooledSlotEntry<T>>()
  /** In-flight close promises tracked so `disposeAll()` waits for every shutdown to finish. */
  readonly #closing = new Set<Promise<void>>()

  /** Creates a bounded LRU pool with optional capacity and idle-timeout overrides. */
  constructor(options: IViteDevServerPoolOptions = {}) {
    this.#maxSlots = Math.max(1, options.maxSlots ?? 4)
    this.#idleMs = Math.max(1, options.idleMs ?? 600_000)
  }

  /** Number of currently active slots in the pool. */
  get size(): number {
    return this.#entries.size
  }

  /** Returns the configured maximum concurrent slot cap. */
  get maxSlots(): number {
    return this.#maxSlots
  }

  /** Iterates active keys in LRU order (oldest first). */
  keys(): IterableIterator<string> {
    return this.#entries.keys()
  }

  /** Tracks an asynchronous close operation so `disposeAll()` can await its completion. */
  #trackClose(value: T): Promise<void> {
    /** Guarded close promise that reports teardown failures without leaving unhandled rejections. */
    const task = value.close().catch((closeErr) => {
      console.error('part-host: failed to close pooled Vite dev server slot:', closeErr)
    })
    this.#closing.add(task)
    void task.finally(() => {
      this.#closing.delete(task)
    })
    return task
  }

  /** Looks up `key`, marking it most-recently-used when present. */
  get(key: string, now = Date.now()): T | undefined {
    /** Stored slot entry. */
    const entry = this.#entries.get(key)
    if (entry === undefined) return undefined
    entry.lastAccessAt = now
    this.#entries.delete(key)
    this.#entries.set(key, entry)
    return entry.value
  }

  /** Inserts or replaces `key`, evicting and closing least-recently-used slots above `maxSlots`. */
  async set(key: string, value: T, now = Date.now()): Promise<void> {
    /** Previous value replaced under the same key, if any. */
    const previous = this.#entries.get(key)
    if (previous !== undefined) {
      this.#entries.delete(key)
      if (previous.value !== value) await this.#trackClose(previous.value)
    }
    this.#entries.set(key, { value, lastAccessAt: now })
    /** Evicted close tasks awaited before returning. */
    const evictions: Promise<void>[] = []
    while (this.#entries.size > this.#maxSlots) {
      /** Oldest key in insertion order. */
      const oldestKey = this.#entries.keys().next().value
      if (oldestKey === undefined) break
      const oldest = this.#entries.get(oldestKey)
      this.#entries.delete(oldestKey)
      if (oldest !== undefined) evictions.push(this.#trackClose(oldest.value))
    }
    if (evictions.length > 0) await Promise.all(evictions)
  }

  /** Removes and closes a single slot by `key`. */
  async delete(key: string): Promise<boolean> {
    /** Entry being removed. */
    const entry = this.#entries.get(key)
    if (entry === undefined) return false
    this.#entries.delete(key)
    await this.#trackClose(entry.value)
    return true
  }

  /** Closes and removes every slot idle for at least `idleMs`; returns the count closed. */
  async sweepIdle(now = Date.now()): Promise<number> {
    /** Keys whose idle age meets or exceeds `#idleMs`. */
    const expired: IPooledSlotEntry<T>[] = []
    for (const [key, entry] of this.#entries) {
      if (now - entry.lastAccessAt >= this.#idleMs) {
        this.#entries.delete(key)
        expired.push(entry)
      }
    }
    if (expired.length === 0) return 0
    await Promise.all(expired.map((entry) => this.#trackClose(entry.value)))
    return expired.length
  }

  /** Closes every active slot and awaits all in-flight close operations. */
  async disposeAll(): Promise<void> {
    /** Snapshot of remaining active entries. */
    const active = [...this.#entries.values()]
    this.#entries.clear()
    for (const entry of active) {
      this.#trackClose(entry.value)
    }
    await Promise.all(this.#closing)
  }
}
