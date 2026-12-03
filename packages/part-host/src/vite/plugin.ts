/**
 * Target-agnostic Vite dev/build plugin (`@migaia/part-host/vite`): Discovers projects under
 * `projectsRoot`, keeps dev output and production build output isolated, invalidates cached plugin
 * modules via `ssrLoadModule` on plugin edits, and serves `/__part/*` dev endpoints.
 */
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import type { IncomingMessage, ServerResponse } from 'node:http'
import { join, resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { checkProject } from '../check.ts'
import { createStore, rewriteConfig } from '../config-rewrite.ts'
import { executeEditCommand } from '../edit-commands.ts'
import type { IGenerateTarget } from '../emit/kit.ts'
import { generate } from '../generate.ts'
import { buildGraph, type IGraph } from '../graph.ts'
import { extractUnitMessageCatalogs } from '../messages.ts'
import { setPluginModuleLoader } from '../scan-plugins.ts'
import { discoverProjects, scanProject, type IDiscoveredProject, type IProject } from '../scan.ts'
import {
  AgentMapController,
  removeDevServerDiscovery,
  writeDevServerDiscovery
} from './agent-map.ts'
import {
  consumeUploadBody,
  extractNodeSnippet,
  findNode,
  readRequestBody,
  sendJson
} from './http.ts'
import { attachDevHtmlMiddleware, type IViteDevServerLike } from './spa.ts'
import { partReactRefresh } from './react-refresh.ts'
import { injectShadcnThemeImport, partTailwind, projectUsesShadcn } from './tailwind.ts'

/** Minimal structural Vite plugin contract so `@migaia/part-host/vite` requires no Vite runtime dep. */
export type IVitePluginLike = {
  readonly name: string
  config?: (config: unknown, env: { readonly command: string }) => void
  configResolved?: (config: { readonly command: string }) => Promise<void> | void
  load?: (id: string) => string | null
  transform?: (code: string, id: string) => string | null
  configureServer?: (server: IViteDevServerLike) => void
}

/** Optional extra dev-server middleware hook (e.g. app mock APIs or preset endpoints). */
export type IDevMiddlewareHook = (
  req: IncomingMessage,
  res: ServerResponse,
  next: () => void
) => void | Promise<void>

/** Active Vite dev servers registered with `partCodegen`, in registration order. */
const ACTIVE_VITE_SERVERS = new Set<IViteDevServerLike>()

/** Default native ESM plugin loader used when no Vite dev server is active. */
function loadPluginNative(entryPath: string): Promise<Record<string, unknown>> {
  return import(pathToFileURL(entryPath).href) as Promise<Record<string, unknown>>
}

/**
 * Loads a plugin module through the most recently registered active Vite server, falling back to
 * another active server or native ESM if a server is closing.
 */
async function loadPluginViaActiveViteServer(entryPath: string): Promise<Record<string, unknown>> {
  /** Snapshot of active servers tried newest-first. */
  const servers = [...ACTIVE_VITE_SERVERS]
  for (let i = servers.length - 1; i >= 0; i -= 1) {
    /** Candidate active Vite server. */
    const srv = servers[i]!
    try {
      return await srv.ssrLoadModule(entryPath)
    } catch {
      // Server may be closing; try remaining active servers before native fallback.
    }
  }
  return loadPluginNative(entryPath)
}

/**
 * Registers an active Vite dev server as a plugin SSR loader without breaking other live Vite
 * servers when multiple workspaces run concurrently.
 */
export function registerActiveViteServer(server: IViteDevServerLike): void {
  ACTIVE_VITE_SERVERS.delete(server)
  ACTIVE_VITE_SERVERS.add(server)
  setPluginModuleLoader(loadPluginViaActiveViteServer)
}

/**
 * Unregisters a closing Vite dev server; restores native ESM loading only when the last active
 * server closes so sibling servers keep working uninterrupted.
 */
export function unregisterActiveViteServer(server: IViteDevServerLike): void {
  ACTIVE_VITE_SERVERS.delete(server)
  if (ACTIVE_VITE_SERVERS.size === 0) {
    setPluginModuleLoader(loadPluginNative)
  }
}

/** Snapshot of one project slot's latest scan, graph, output directory, and error state. */
export type IPartCodegenSlotSnapshot = {
  readonly project?: IProject
  readonly graph?: IGraph
  readonly outDir?: string
  readonly lastError?: string
}

/** Programmatic control handle exposed to callers via `IPartCodegenOptions.onHostReady`. */
export type IPartCodegenController = {
  refreshSlot(projectId?: string): Promise<void>
  getSlotState(projectId?: string): IPartCodegenSlotSnapshot | undefined
}

/** Options for `partCodegen`. */
export type IPartCodegenOptions = {
  /** Directory containing `<org>/<name>` projects. */
  readonly projectsRoot: string
  /** Root output directory for dev-generated files (build writes to `<outDir>-build`). */
  readonly outDir: string
  /** Codegen target (e.g. `reactTarget` from `@migaia/part-plugin-react`). */
  readonly target: IGenerateTarget
  /** Default project id when a request omits `?project=`. */
  readonly defaultProject?: string
  /** Optional plugins directory to watch for live plugin HMR regeneration. */
  readonly pluginsRoot?: string
  /** Optional map of dev SPA pathname prefixes to HTML entry files (e.g. `{ '/studio': ... }`). */
  readonly htmlRoutes?: Readonly<Record<string, string>>
  /** Optional custom middleware invoked before built-in `/__part/*` routes. */
  readonly middleware?: IDevMiddlewareHook
  /** Optional hook normalizing scanned legacy projects before code generation. */
  readonly normalizeProject?: (project: IProject) => IProject
  /** Optional callback receiving programmatic refresh and snapshot controls for this host. */
  readonly onHostReady?: (controller: IPartCodegenController) => void
}

/** Result of one scan + graph + generate cycle. */
type IRunResult = Awaited<ReturnType<typeof runOne>>

/** Mutable state slot owned per discovered project inside `PartCodegenHost`. */
type IProjectSlot = {
  readonly info: IDiscoveredProject
  last?: IRunResult
  lastError?: string
}

/** Scans, builds the graph, and generates code for one project root using `target`. */
async function runOne(
  root: string,
  outDir: string,
  dev: boolean,
  bust: string,
  target: IGenerateTarget,
  normalizeProject?: (project: IProject) => IProject
) {
  /** Scanned project model. */
  const scanned = await scanProject(root, bust)
  /** Relationship graph built from the scanned project. */
  const graph = buildGraph(scanned)
  /** Normalized project passed to codegen when `normalizeProject` is configured. */
  const projectForEmit =
    graph.problems.length === 0 && normalizeProject !== undefined
      ? normalizeProject(scanned)
      : scanned
  /** Written output file paths (skipped when graph has problems). */
  const written =
    graph.problems.length === 0 ? generate(projectForEmit, graph, { outDir, dev }, target) : []
  return { project: scanned, graph, written }
}

/** Invalidates written generated files in Vite's `moduleGraph` with an HMR timestamp. */
function invalidateWrittenModules(
  server: IViteDevServerLike | undefined,
  writtenFiles: readonly string[]
): void {
  if (server === undefined || writtenFiles.length === 0) return
  const graph = server.moduleGraph
  if (
    typeof graph.getModulesByFile === 'function' &&
    typeof graph.invalidateModule === 'function'
  ) {
    /** Shared seen set and timestamp so imported generated modules receive `?t=` cache-busting. */
    const seen = new Set<unknown>()
    const timestamp = Date.now()
    for (const file of writtenFiles) {
      const mods = graph.getModulesByFile(file)
      if (mods === undefined) continue
      for (const mod of mods) {
        graph.invalidateModule(mod, seen, timestamp, true)
      }
    }
    return
  }
  graph.invalidateAll()
}

/** Stateful multi-project dev host owned by one `partCodegen` Vite plugin instance. */
class PartCodegenHost {
  /** Plugin configuration options. */
  readonly #options: IPartCodegenOptions
  /** Resolved plugins directory watched for shared part and plugin edits. */
  readonly #pluginsRoot: string
  /** Active project slots keyed by `<org>/<name>`. */
  readonly #slots = new Map<string, IProjectSlot>()
  /** Per-slot promise chains serializing concurrent HTTP edits and file-watcher refreshes. */
  readonly #slotQueues = new Map<string, Promise<void>>()
  /** Slot ids that already have a coalesced watcher refresh waiting in `#slotQueues`. */
  readonly #queuedWatcherRefreshes = new Set<string>()
  /** True during `vite dev`, false during `vite build`. */
  #dev = true
  /** Monotonic refresh counter passed to `scanProject`. */
  #version = 0
  /** Active output root: `options.outDir` while serving, `<outDir>-build` during `vite build`. */
  #outDir: string

  /** Initializes the host and discovers available projects. */
  constructor(options: IPartCodegenOptions) {
    this.#options = options
    this.#outDir = options.outDir
    this.#pluginsRoot = options.pluginsRoot ?? resolve(options.projectsRoot, '..', 'plugins')
    this.#syncDiscoveredProjects()
  }

  /** Switches generation to `outDir` (used by `vite build` so dev output is never overwritten). */
  useOutDir(outDir: string): void {
    this.#outDir = outDir
    this.#slots.clear()
    this.#syncDiscoveredProjects()
  }

  /** Syncs `#slots` with currently discovered `<org>/<name>` folders. */
  #syncDiscoveredProjects(): void {
    /** Currently discovered projects on disk. */
    const discovered = discoverProjects(this.#options.projectsRoot, this.#outDir)
    /** Active project ids for stale slot pruning. */
    const activeIds = new Set<string>()
    for (const info of discovered) {
      activeIds.add(info.id)
      if (!this.#slots.has(info.id)) this.#slots.set(info.id, { info })
    }
    for (const existingId of this.#slots.keys()) {
      if (!activeIds.has(existingId)) this.#slots.delete(existingId)
    }
  }

  /** Returns the default project id (`options.defaultProject` or first non-studio app project). */
  #defaultProjectId(): string {
    if (this.#options.defaultProject && this.#slots.has(this.#options.defaultProject)) {
      return this.#options.defaultProject
    }
    for (const slot of this.#slots.values()) {
      if (slot.info.isLibrary || slot.info.isStudio) continue
      return slot.info.id
    }
    return this.#slots.keys().next().value ?? 'local/app'
  }

  /** Resolves the requested project slot from `?project=<org/name>` (defaulting to the app project). */
  #resolveSlot(url: URL): IProjectSlot | undefined {
    /** Explicit `?project=<id>` query parameter. */
    const projectParam = url.searchParams.get('project')
    if (projectParam && this.#slots.has(projectParam)) return this.#slots.get(projectParam)
    return this.#slots.get(this.#defaultProjectId())
  }

  /** Lists all known projects for `/__part/projects` and `/__part/state`. */
  #projectSummaries() {
    const list: {
      readonly id: string
      readonly org: string
      readonly project: string
      readonly title: string
      readonly isStudio: boolean
      readonly previewUrl: string
    }[] = []
    for (const slot of this.#slots.values()) {
      list.push({
        id: slot.info.id,
        org: slot.info.org,
        project: slot.info.project,
        title: slot.info.title,
        isStudio: slot.info.isStudio,
        previewUrl: slot.info.previewUrl
      })
    }
    return list
  }

  /** Runs `work` strictly sequentially after all prior queued operations for `slotId`. */
  #enqueueSlot<T>(slotId: string, work: () => Promise<T>): Promise<T> {
    /** Prior tail promise for `slotId` (always settles without rejecting). */
    const prev = this.#slotQueues.get(slotId) ?? Promise.resolve()
    /** Chained execution promise returning `work()`'s outcome to the caller. */
    const run = prev.then(work)
    /** Settled tail stored for subsequent callers on the same slot. */
    const tail = run.then(
      () => undefined,
      () => undefined
    )
    this.#slotQueues.set(slotId, tail)
    void tail.then(() => {
      if (this.#slotQueues.get(slotId) === tail) {
        this.#slotQueues.delete(slotId)
      }
    })
    return run
  }

  /** Executes one unqueued regeneration pass for `slot` (must be called inside `#enqueueSlot`). */
  async #runRefreshSlot(slot: IProjectSlot, server?: IViteDevServerLike): Promise<void> {
    if (!existsSync(slot.info.root)) return
    /** Whether the previous refresh had an active error (for overlay recovery reload). */
    const hadError = slot.lastError !== undefined
    /** Whether this slot had already completed at least one initial generation pass. */
    const hadPreviousRun = slot.last !== undefined
    /** Whether the previous pass already emitted an `i18n` export in `wiring.ts`. */
    const prevHadMessages =
      slot.last !== undefined &&
      [...slot.last.project.units.values()].some((u) => u.kind === 'messages')
    try {
      slot.last = await runOne(
        slot.info.root,
        slot.info.outDir,
        this.#dev,
        String(++this.#version),
        this.#options.target,
        this.#options.normalizeProject
      )
      invalidateWrittenModules(server, slot.last.written)
      slot.lastError =
        slot.last.graph.problems.length > 0 ? slot.last.graph.problems.join('\n') : undefined
      /**
       * True when `wiring.ts` itself changed after initial boot (e.g. first `messages/*.ts` unit
       * added).
       */
      const nextHasMessages = [...slot.last.project.units.values()].some(
        (u) => u.kind === 'messages'
      )
      const wiringRewritten = slot.last.written.includes(join(slot.info.outDir, 'wiring.ts'))
      if (slot.lastError !== undefined) {
        server?.ws?.send({
          type: 'error',
          err: { message: slot.lastError, stack: '', plugin: 'part-codegen' }
        })
      } else if (
        hadError ||
        (hadPreviousRun && wiringRewritten && !prevHadMessages && nextHasMessages)
      ) {
        server?.ws?.send({ type: 'full-reload' })
      }
      if (slot.last.written.length > 0) {
        server?.config.logger.info(
          `[part:${slot.info.id}] regenerated ${slot.last.written.length} file(s)`
        )
      }
    } catch (error) {
      slot.lastError = String(error)
      server?.config.logger.error(`[part:${slot.info.id}] ${slot.lastError}`)
      server?.ws?.send({
        type: 'error',
        err: { message: slot.lastError, stack: '', plugin: 'part-codegen' }
      })
    }
  }

  /** Regenerates one project slot sequentially, keeping its last working output on error. */
  async refreshSlot(projectId?: string, server?: IViteDevServerLike): Promise<void> {
    /**
     * Target project slot (falling back to the host's default project when `projectId` differs from
     * manifest org/project).
     */
    const slot =
      (projectId !== undefined ? this.#slots.get(projectId) : undefined) ??
      this.#slots.get(this.#defaultProjectId())
    if (!slot || !existsSync(slot.info.root)) return
    await this.#enqueueSlot(slot.info.id, () => this.#runRefreshSlot(slot, server))
  }

  /** Coalesces redundant file-watcher events per slot behind any active edit or refresh task. */
  #scheduleWatcherRefresh(slot: IProjectSlot, server: IViteDevServerLike): void {
    if (this.#queuedWatcherRefreshes.has(slot.info.id)) return
    this.#queuedWatcherRefreshes.add(slot.info.id)
    void this.#enqueueSlot(slot.info.id, async () => {
      this.#queuedWatcherRefreshes.delete(slot.info.id)
      await this.#runRefreshSlot(slot, server)
    })
  }

  /** Regenerates all discovered projects (skipping libraries and studio during production builds). */
  async refreshAll(dev: boolean, server?: IViteDevServerLike): Promise<void> {
    this.#dev = dev
    this.#syncDiscoveredProjects()
    for (const slot of this.#slots.values()) {
      if (slot.info.isLibrary) continue
      if (!this.#dev && slot.info.isStudio) continue
      await this.refreshSlot(slot.info.id, server)
    }
  }

  /** Handles file-watcher events inside `projectsRoot` or `pluginsRoot`. */
  handleFileChange(file: string, server: IViteDevServerLike): void {
    /** Normalized absolute path of the changed file. */
    const absFile = resolve(file)
    if (absFile.startsWith(`${this.#pluginsRoot}/`) || absFile === this.#pluginsRoot) {
      server.moduleGraph.invalidateAll()
      for (const slot of this.#slots.values()) this.#scheduleWatcherRefresh(slot, server)
      return
    }
    if (!absFile.startsWith(`${this.#options.projectsRoot}/`)) return
    this.#syncDiscoveredProjects()
    for (const slot of this.#slots.values()) {
      if (absFile.startsWith(`${slot.info.root}/`) || absFile === slot.info.root) {
        this.#scheduleWatcherRefresh(slot, server)
        return
      }
    }
  }

  /** Serializes project state payload for `/__part/state`. */
  #buildStatePayload(slot: IProjectSlot): Record<string, unknown> {
    /** Last scanned project model for this slot. */
    const project = slot.last?.project
    const parts: Record<string, unknown>[] = []
    const units: Record<string, unknown>[] = []
    const fragments: Record<string, unknown>[] = []
    if (project !== undefined) {
      for (const u of project.units.values()) {
        /** Extracted static locale catalogs attached onto `messages` units for studio state parity. */
        const rawCatalogs = extractUnitMessageCatalogs(u)
        const entry = {
          kind: u.kind,
          id: u.id,
          localId: u.localId,
          origin: u.origin,
          ...(u.source === undefined ? {} : { source: u.source }),
          path: u.path,
          config: rawCatalogs !== undefined ? { ...u.config, locales: rawCatalogs } : u.config
        }
        units.push(entry)
        if (u.kind === 'part') parts.push(entry)
      }
      for (const f of project.fragments.values()) {
        fragments.push({
          id: f.id,
          localId: f.localId,
          origin: f.origin,
          ...(f.source === undefined ? {} : { source: f.source }),
          path: f.path,
          definition: f.definition
        })
      }
    }
    return {
      project: slot.info.id,
      previewUrl: slot.info.previewUrl,
      projects: this.#projectSummaries(),
      error: slot.lastError,
      graph: slot.last?.graph,
      pages: project?.pages,
      parts,
      units,
      fragments,
      storeShapes: project ? Object.fromEntries(project.storeShapes) : {}
    }
  }

  /**
   * Handles all `/__part/*` dev server HTTP endpoints (excluding `/__part/edit` and
   * `/__part/agent/*`).
   */
  async handleRequest(
    req: IncomingMessage,
    res: ServerResponse,
    server: IViteDevServerLike
  ): Promise<void> {
    /** Parsed request URL relative to localhost. */
    const url = new URL(req.url ?? '/', 'http://localhost')

    if (url.pathname === '/__part/upload' && req.method === 'POST') {
      try {
        const result = await consumeUploadBody(req)
        if (!res.writableEnded) sendJson(res, 200, { ok: !result.aborted, bytes: result.bytes })
      } catch (error) {
        if (!res.writableEnded) sendJson(res, 500, { ok: false, error: String(error) })
      }
      return
    }

    if (url.pathname === '/__part/projects') {
      this.#syncDiscoveredProjects()
      sendJson(res, 200, {
        projects: this.#projectSummaries(),
        defaultProject: this.#defaultProjectId()
      })
      return
    }

    /** Target project slot for this API request. */
    const slot = this.#resolveSlot(url)
    if (slot === undefined) {
      sendJson(res, 404, { error: 'unknown project' })
      return
    }

    if (url.pathname === '/__part/state') {
      sendJson(res, 200, this.#buildStatePayload(slot))
      return
    }

    if (url.pathname === '/__part/check' && slot.last) {
      sendJson(res, 200, checkProject(slot.last.project))
      return
    }

    if (url.pathname === '/__part/node-code') {
      const pageId = url.searchParams.get('page') ?? ''
      const nodeId = url.searchParams.get('node') ?? ''
      const page = slot.last?.project.pages.find((p) => p.id === pageId)
      const genPath = join(slot.info.outDir, 'pages', `${pageId}.tsx`)
      const generated = existsSync(genPath) ? readFileSync(genPath, 'utf8') : ''
      sendJson(res, 200, {
        metadata: page ? findNode(page.root, nodeId) : undefined,
        code: extractNodeSnippet(generated, nodeId)
      })
      return
    }

    if (url.pathname === '/__part/open') {
      const relFile = url.searchParams.get('file') ?? ''
      sendJson(res, 200, { url: `vscode://file${join(slot.info.root, relFile)}` })
      return
    }

    await this.#handleWriteRequest(req, res, server, url, slot)
  }

  /** Handles `POST /__part/store/<id>` and `POST /__part/page/<id>` mutations. */
  async #handleWriteRequest(
    req: IncomingMessage,
    res: ServerResponse,
    server: IViteDevServerLike,
    url: URL,
    slot: IProjectSlot
  ): Promise<void> {
    /** Match for `POST /__part/store/<storeId>`. */
    const storeWrite = /^\/__part\/store\/([a-z0-9-]+)$/.exec(url.pathname)
    if (storeWrite && req.method === 'POST') {
      const { config, create } = JSON.parse(await readRequestBody(req)) as {
        readonly config: Record<string, unknown>
        readonly create?: boolean
      }
      const file = join(slot.info.root, 'stores', `${storeWrite[1]}.ts`)
      try {
        await this.#enqueueSlot(slot.info.id, async () => {
          if (create) createStore(file, config)
          else rewriteConfig(file, config)
          await this.#runRefreshSlot(slot, server)
        })
        sendJson(res, 200, { ok: slot.lastError === undefined, error: slot.lastError })
      } catch (error) {
        sendJson(res, 409, { ok: false, error: String(error) })
      }
      return
    }

    /** Match for `POST /__part/page/<pageId>`. */
    const pageWrite = /^\/__part\/page\/([a-z0-9-]+)$/.exec(url.pathname)
    if (pageWrite && req.method === 'POST') {
      const page = JSON.parse(await readRequestBody(req)) as Record<string, unknown>
      delete page.path
      await this.#enqueueSlot(slot.info.id, async () => {
        writeFileSync(
          join(slot.info.root, 'pages', `${pageWrite[1]}.json`),
          `${JSON.stringify(page, null, 2)}\n`
        )
        await this.#runRefreshSlot(slot, server)
      })
      sendJson(res, 200, { ok: slot.lastError === undefined, error: slot.lastError })
      return
    }

    sendJson(res, 404, {})
  }

  /** Handles `POST /__part/edit` using the shared deterministic edit command engine. */
  async handleEditRequest(
    req: IncomingMessage,
    res: ServerResponse,
    server: IViteDevServerLike
  ): Promise<void> {
    if (req.method !== 'POST') {
      sendJson(res, 405, { ok: false, error: 'method not allowed' })
      return
    }
    const url = new URL(req.url ?? '/', 'http://localhost')
    try {
      const body = JSON.parse(await readRequestBody(req)) as Record<string, unknown>
      const explicitProject =
        url.searchParams.get('project') ??
        (typeof body.project === 'string' ? body.project : undefined)
      const slot =
        explicitProject && this.#slots.has(explicitProject)
          ? this.#slots.get(explicitProject)
          : this.#resolveSlot(url)
      if (slot === undefined) {
        sendJson(res, 404, { ok: false, code: 'EDIT_TARGET_NOT_FOUND', error: 'unknown project' })
        return
      }
      const command = typeof body.command === 'string' ? body.command : ''
      const payload =
        body.payload !== null && typeof body.payload === 'object' && !Array.isArray(body.payload)
          ? (body.payload as Record<string, unknown>)
          : body
      const result = await this.#enqueueSlot(slot.info.id, async () => {
        const editRes = executeEditCommand(slot.info.root, command, payload)
        await this.#runRefreshSlot(slot, server)
        return editRes
      })
      sendJson(res, 200, {
        ...result,
        ...(slot.lastError === undefined ? {} : { refreshError: slot.lastError })
      })
    } catch (error) {
      const code =
        error && typeof error === 'object' && 'code' in error
          ? String((error as { code: unknown }).code)
          : 'EDIT_FAILED'
      const status =
        code === 'EDIT_TARGET_NOT_FOUND' ? 404 : code === 'CONFIG_NOT_LITERAL' ? 409 : 400
      sendJson(res, status, {
        ok: false,
        code,
        error: error instanceof Error ? error.message : String(error)
      })
    }
  }
  /** Per-project agent-map activity trail and focus controller. */
  readonly #agentMap = new AgentMapController()

  /** Handles `POST /__part/agent/event` and `GET|POST /__part/agent/focus`. */
  async handleAgentMapRequest(
    req: IncomingMessage,
    res: ServerResponse,
    server: IViteDevServerLike
  ): Promise<void> {
    const url = new URL(req.url ?? '/', 'http://localhost')
    const slot = this.#resolveSlot(url)
    if (slot === undefined) {
      sendJson(res, 404, { ok: false, code: 'EDIT_TARGET_NOT_FOUND', error: 'unknown project' })
      return
    }
    await this.#agentMap.handleHttpRequest(req, res, server, slot.info.id, () =>
      slot.last === undefined ? undefined : { project: slot.last.project, graph: slot.last.graph }
    )
  }

  /**
   * Writes `.part/dev-server.json` in every discovered project root so `partom mcp` finds this
   * server.
   */
  registerDevServerDiscovery(url: string): void {
    for (const slot of this.#slots.values()) {
      writeDevServerDiscovery(slot.info.root, url)
    }
  }

  /** Cleans up `.part/dev-server.json` in every discovered project root on server close. */
  cleanupDevServerDiscovery(): void {
    for (const slot of this.#slots.values()) {
      removeDevServerDiscovery(slot.info.root)
    }
  }

  /**
   * Returns the latest scanned project, graph, output directory, and error snapshot for
   * `projectId`.
   */
  getSlotState(projectId?: string): IPartCodegenSlotSnapshot | undefined {
    /**
     * Target project slot (falling back to the host's default project when `projectId` differs from
     * manifest org/project).
     */
    const slot =
      (projectId !== undefined ? this.#slots.get(projectId) : undefined) ??
      this.#slots.get(this.#defaultProjectId())
    if (slot === undefined) return undefined
    return {
      outDir: slot.info.outDir,
      ...(slot.last?.project === undefined ? {} : { project: slot.last.project }),
      ...(slot.last?.graph === undefined ? {} : { graph: slot.last.graph }),
      ...(slot.lastError === undefined ? {} : { lastError: slot.lastError })
    }
  }

  /** Returns true when `modulePath` is the generated `app.tsx` of a `shadcn`-enabled project. */
  shouldInjectShadcnTheme(modulePath: string): boolean {
    if (!modulePath.endsWith('/app.tsx')) return false
    for (const slot of this.#slots.values()) {
      if (!projectUsesShadcn(slot.last?.project)) continue
      /** Expected generated app entry path for this project slot. */
      const slotApp = join(slot.info.outDir, 'app.tsx')
      if (
        modulePath === slotApp ||
        modulePath.endsWith(`/${slot.info.org}/${slot.info.project}/app.tsx`)
      ) {
        return true
      }
    }
    return false
  }
}

/**
 * Creates the Vite codegen plugin array managing all projects under `options.projectsRoot`,
 * bundling `@tailwindcss/vite` so any project enabling `shadcn` automatically compiles Tailwind v4
 * and `@migaia/part-plugin-shadcn/theme.css` in dev and production builds.
 */
export function partCodegen(options: IPartCodegenOptions): readonly IVitePluginLike[] {
  /** Per-plugin host instance holding discovered project slots. */
  const host = new PartCodegenHost(options)
  /** Resolved plugins directory to add to Vite's file watcher. */
  const pluginsRoot = options.pluginsRoot ?? resolve(options.projectsRoot, '..', 'plugins')
  /** Generated output used by `vite build`; kept apart from the dev output in `options.outDir`. */
  const buildOutDir = `${options.outDir}-build`
  /** Prefix of every dev-generated module path. */
  const devOutPrefix = `${options.outDir}/`
  /** True while running `vite build`; set in `config`. */
  let building = false

  /** Core codegen Vite plugin handling scan, HMR, `/__part/edit`, and shadcn theme CSS injection. */
  const codegenPlugin: IVitePluginLike = {
    name: 'part-codegen',
    config(_userConfig, env) {
      building = env.command === 'build'
    },
    async configResolved(config) {
      if (config.command === 'build') host.useOutDir(buildOutDir)
      await host.refreshAll(config.command === 'serve')
    },
    load(id) {
      if (!building) return null
      /** Module path without query. */
      const path = id.split('?')[0]
      if (!path.startsWith(devOutPrefix)) return null
      return readFileSync(buildOutDir + path.slice(options.outDir.length), 'utf8')
    },
    transform(code, id) {
      /** Normalized module path without Vite query suffixes. */
      const path = id.split('?')[0]
      if (!host.shouldInjectShadcnTheme(path)) return null
      return injectShadcnThemeImport(code)
    },
    configureServer(server) {
      registerActiveViteServer(server)
      options.onHostReady?.({
        refreshSlot: (projectId?: string) => host.refreshSlot(projectId, server),
        getSlotState: (projectId?: string) => host.getSlotState(projectId)
      })
      server.watcher.add(options.projectsRoot)
      if (existsSync(pluginsRoot)) server.watcher.add(pluginsRoot)
      server.watcher.on('change', (file) => host.handleFileChange(file, server))
      server.watcher.on('add', (file) => host.handleFileChange(file, server))
      server.watcher.on('unlink', (file) => host.handleFileChange(file, server))
      if (options.htmlRoutes !== undefined) {
        attachDevHtmlMiddleware(server, options.htmlRoutes)
      }
      if (options.middleware !== undefined) {
        const customMiddleware = options.middleware
        server.middlewares.use((req, res, next) => {
          void customMiddleware(req, res, next)
        })
      }
      const httpSrv = (
        server as IViteDevServerLike & {
          readonly httpServer?: {
            address(): { readonly address: string; readonly port: number } | string | null
            once(event: string, listener: () => void): void
          }
        }
      ).httpServer
      if (httpSrv !== undefined) {
        httpSrv.once('listening', () => {
          const addr = httpSrv.address()
          if (addr !== null && typeof addr === 'object' && addr.port > 0) {
            host.registerDevServerDiscovery(`http://127.0.0.1:${addr.port}`)
          }
        })
        httpSrv.once('close', () => {
          unregisterActiveViteServer(server)
          host.cleanupDevServerDiscovery()
        })
      }
      server.middlewares.use((req, res, next) => {
        const reqUrl = req.url ?? ''
        if (reqUrl === '/__part/edit' || reqUrl.startsWith('/__part/edit?')) {
          void host.handleEditRequest(req, res, server)
          return
        }
        if (
          reqUrl === '/__part/agent/event' ||
          reqUrl.startsWith('/__part/agent/event?') ||
          reqUrl === '/__part/agent/focus' ||
          reqUrl.startsWith('/__part/agent/focus?')
        ) {
          void host.handleAgentMapRequest(req, res, server)
          return
        }
        if (!reqUrl.startsWith('/__part/')) return next()
        void host.handleRequest(req, res, server)
      })
    }
  }

  return [codegenPlugin, ...partReactRefresh(), ...(partTailwind() as readonly IVitePluginLike[])]
}
