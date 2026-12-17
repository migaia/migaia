/**
 * Target-agnostic Vite dev/build plugin (`@migaia/part-host/vite`): Discovers projects under
 * `projectsRoot`, keeps dev output and production build output isolated, invalidates cached plugin
 * modules via `ssrLoadModule` on plugin edits, and serves `/__part/*` dev endpoints.
 */
import { existsSync, readFileSync, realpathSync, writeFileSync } from 'node:fs'
import type { IncomingMessage, ServerResponse } from 'node:http'
import { join, resolve } from 'node:path'
import { checkProject } from '../check.ts'
import { createStore, rewriteConfig } from '../config-rewrite.ts'
import { executeEditCommand } from '../edit-commands.ts'
import { editOptionsFor } from '../edit-slots.ts'
import { projectUnitTypes } from '../unit-types.ts'
import { projectHttpState } from '../project-http.ts'
import { projectRouterState } from '../project-router.ts'
import { createHostError, HostErrorCode } from '../error-code.ts'
import type { IGenerateTarget } from '../emit/kit.ts'
import { generate } from '../generate.ts'
import { buildGraph, type IGraph } from '../graph.ts'
import { extractUnitMessageCatalogs } from '../messages.ts'
import type { IPluginModuleLoader } from '../scan-plugins.ts'
import { resolveProjectAlias } from '../project-aliases.ts'
import { discoverProjects, scanProject, type IDiscoveredProject, type IProject } from '../scan.ts'
import { hostErrorText } from '../text.ts'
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
import { unitSourceAnswer, unitSourceUrl, vscodeFileUrl } from '../unit-source.ts'
import { baseRevision, NO_OWN_PAGES, PageRevisions, readPageFiles } from './page-revisions.ts'
import { attachDevHtmlMiddleware, type IViteDevServerLike } from './spa.ts'
import { attachSelfImportStampMiddleware, HotVersions, isScriptUrl } from './self-import-stamp.ts'
import { changedSources, readSourceStamps } from './source-stamps.ts'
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
  /** Filters the modules Vite's file watcher hot-updates for `file`; `undefined` keeps them all. */
  hotUpdate?: (options: { readonly file: string }) => readonly unknown[] | undefined
  /** Runs when the build ends or the dev server closes; Vite awaits it before `close()` resolves. */
  closeBundle?: () => Promise<void> | void
}

/** Pre-phase Vite plugin mapping specifiers through the importing project's path aliases. */
type IAliasPlugin = IVitePluginLike & {
  readonly enforce: 'pre'
  readonly resolveId: (
    this: IAliasResolveContext,
    source: string,
    importer?: string
  ) => Promise<string | null>
}

/** Subset of Vite's `resolveId` hook context the project alias resolver uses. */
type IAliasResolveContext = {
  readonly resolve?: (
    source: string,
    importer: string | undefined,
    options: { readonly skipSelf: boolean }
  ) => Promise<{ readonly id: string } | null>
}

/** Optional extra dev-server middleware hook (e.g. app mock APIs or preset endpoints). */
export type IDevMiddlewareHook = (
  req: IncomingMessage,
  res: ServerResponse,
  next: () => void
) => void | Promise<void>

/** Most errors `describeRefreshError` lists; bounds the walk on cyclic cause chains. */
const MAX_REFRESH_ERROR_CAUSES = 8

/** Formats one error as `[CODE] message` when it carries a code, else its message. */
function describeOneError(error: unknown): string {
  /** Code carried by `error`, when it is a coded error. */
  const code =
    typeof error === 'object' && error !== null
      ? (error as { readonly code?: unknown }).code
      : undefined
  /** Message of `error`. */
  const message = error instanceof Error ? error.message : String(error)
  return typeof code === 'string' ? `[${code}] ${message}` : message
}

/**
 * Formats a failed refresh for the dev overlay and `/__part/state`: the outer error, then every
 * cause message and every `AggregateError` entry, so the underlying failure (for example a plugin's
 * syntax error) stays visible next to the host error that wraps it. At most
 * `MAX_REFRESH_ERROR_CAUSES` errors are listed, which also bounds cyclic cause chains.
 */
function describeRefreshError(error: unknown): string {
  /** Formatted lines, outermost error first. */
  const lines: string[] = []
  /** Errors still to format, in display order (a queue read through `next`). */
  const pending: unknown[] = [error]
  for (let next = 0; next < pending.length && lines.length < MAX_REFRESH_ERROR_CAUSES; next += 1) {
    /** Error currently being formatted. */
    const current = pending[next]
    lines.push(describeOneError(current))
    if (current instanceof AggregateError) pending.push(...current.errors)
    if (current instanceof Error && current.cause !== undefined) pending.push(current.cause)
  }
  return lines.join('\ncaused by: ')
}

/** Builds the plugin module loader that evaluates plugin entries in `server`'s module graph. */
function serverPluginLoader(server: IViteDevServerLike): IPluginModuleLoader {
  return (entryPath) => server.ssrLoadModule(entryPath)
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
  /** Runtime export names of the slot's generated `wiring.ts` after the last successful pass. */
  wiringExports?: ReadonlySet<string>
  /** Revisions of the slot's pages: followed by the editor, checked on page writes. */
  readonly revisions: PageRevisions
  /** Module source stamps read by the last refresh, to push the sources an edit changed. */
  sources?: ReadonlyMap<string, string>
}

/** Absolute paths of the files an edit command wrote (its main file and any others). */
function editedFiles(
  root: string,
  result: { readonly file: string; readonly files?: readonly string[] }
): ReadonlySet<string> {
  /** Files written. */
  const files = new Set<string>([resolve(root, result.file)])
  for (const file of result.files ?? []) files.add(resolve(root, file))
  return files
}

/** Matches one exported runtime binding of generated `wiring.ts`; type-only exports are skipped. */
const WIRING_EXPORT_PATTERN =
  /^export\s+(?:async\s+)?(?:const|let|var|function|class)\s+([A-Za-z_$][\w$]*)/gm

/** Reads the runtime export names of a generated `wiring.ts` (empty when the file is absent). */
function readWiringExports(wiringPath: string): ReadonlySet<string> {
  /** Collected export names. */
  const names = new Set<string>()
  if (!existsSync(wiringPath)) return names
  for (const match of readFileSync(wiringPath, 'utf8').matchAll(WIRING_EXPORT_PATTERN)) {
    names.add(match[1]!)
  }
  return names
}

/** Returns true when both export name sets hold exactly the same names. */
function sameExportNames(left: ReadonlySet<string>, right: ReadonlySet<string>): boolean {
  if (left.size !== right.size) return false
  for (const name of left) if (!right.has(name)) return false
  return true
}

/** Scans, builds the graph, and generates code for one project root using `target`. */
async function runOne(
  root: string,
  outDir: string,
  dev: boolean,
  bust: string,
  target: IGenerateTarget,
  loadPluginModule: IPluginModuleLoader | undefined
) {
  /** Scanned project model. */
  const scanned = await scanProject(
    root,
    bust,
    loadPluginModule === undefined ? {} : { loadPluginModule }
  )
  /** Relationship graph built from the scanned project. */
  const graph = buildGraph(scanned)
  /** Written output file paths (skipped when graph has problems). */
  const written =
    graph.problems.length === 0 ? generate(scanned, graph, { outDir, dev }, target) : []
  return { project: scanned, graph, written }
}

/**
 * Invalidates written generated files in Vite's `moduleGraph` with an HMR timestamp and returns the
 * modules it invalidated. A graph without per-file lookup is invalidated whole and returns none.
 */
function invalidateWrittenModules(
  server: IViteDevServerLike | undefined,
  writtenFiles: readonly string[]
): unknown[] {
  if (server === undefined || writtenFiles.length === 0) return []
  const graph = server.moduleGraph
  if (
    typeof graph.getModulesByFile === 'function' &&
    typeof graph.invalidateModule === 'function'
  ) {
    /** Shared seen set and timestamp so imported generated modules receive `?t=` cache-busting. */
    const seen = new Set<unknown>()
    const timestamp = Date.now()
    /** Modules of the written files, in write order. */
    const invalidated: unknown[] = []
    for (const file of writtenFiles) {
      // Vite keys modules by real path; an output dir under a symlink (macOS `/var` temp dirs)
      // would otherwise miss here and leave the stale transform cached for the next reload.
      const mods = graph.getModulesByFile(file) ?? graph.getModulesByFile(realPathOf(file))
      if (mods === undefined) continue
      for (const mod of mods) {
        graph.invalidateModule(mod, seen, timestamp, true)
        invalidated.push(mod)
      }
    }
    return invalidated
  }
  graph.invalidateAll()
  return []
}

/**
 * Keeps in `versions` the code of script module `mod` at the hot timestamp of the update just sent
 * for it, so a browser that fetches that update late still gets this version. A module that fails
 * to transform keeps no version; the failure is reported, and the browser's own request reports it
 * again through Vite.
 */
async function recordHotVersion(
  server: IViteDevServerLike,
  mod: unknown,
  versions: HotVersions
): Promise<void> {
  /** Module URL and the hot timestamp of its last update. */
  const { url, lastHMRTimestamp } = mod as {
    readonly url?: unknown
    readonly lastHMRTimestamp?: unknown
  }
  if (server.transformRequest === undefined) return
  if (typeof url !== 'string' || !isScriptUrl(url)) return
  if (typeof lastHMRTimestamp !== 'number' || lastHMRTimestamp <= 0) return
  try {
    /** Module as the browser receives it now. */
    const result = await server.transformRequest(url)
    if (result !== null) versions.record(url, lastHMRTimestamp, result.code)
  } catch (error) {
    server.config.logger.error(describeRefreshError(error))
  }
}

/**
 * Pushes the hot update of each rewritten module to the connected clients, keeping each pushed
 * script version in `versions`. The refresh is the only sender for generated scripts (see the
 * plugin's `hotUpdate`): the file watcher reports a write as soon as it lands, ahead of the sources
 * the refresh pushes first, and its event can also arrive late or be lost under load.
 */
async function pushWrittenModules(
  server: IViteDevServerLike | undefined,
  modules: readonly unknown[],
  versions: HotVersions
): Promise<void> {
  if (server?.reloadModule === undefined) return
  for (const mod of modules) {
    await server.reloadModule(mod)
    await recordHotVersion(server, mod, versions)
  }
}

/** Real path of a file that was just written, or the path itself when it cannot be resolved. */
function realPathOf(file: string): string {
  // A file removed again since the write has no real path; the plain lookup already missed.
  return existsSync(file) ? realpathSync(file) : file
}

/** Stateful multi-project dev host owned by one `partCodegen` Vite plugin instance. */
class PartCodegenHost {
  /** Plugin configuration options. */
  readonly #options: IPartCodegenOptions
  /** Resolved plugins directory watched for shared part and plugin edits. */
  readonly #pluginsRoot: string
  /** Active project slots keyed by `<org>/<name>`. */
  readonly #slots = new Map<string, IProjectSlot>()
  /**
   * Active project slots keyed by project root, both as discovered and as real path (Vite reports
   * importers by real path), so an importer finds its project in O(1).
   */
  readonly #slotsByRoot = new Map<string, IProjectSlot>()
  /** `options.projectsRoot` as given and as real path; project roots sit two folders below it. */
  readonly #projectsRoots: readonly string[]
  /** Generated files a refresh wrote and pushed, by written and real path. */
  readonly #pushedOutputs = new Set<string>()
  /** Code of the recent hot versions this host pushed, served to late requests for them. */
  readonly hotVersions = new HotVersions()
  /** Per-slot promise chains serializing concurrent HTTP edits and file-watcher refreshes. */
  readonly #slotQueues = new Map<string, Promise<void>>()
  /** Slot ids that already have a coalesced watcher refresh waiting in `#slotQueues`. */
  readonly #queuedWatcherRefreshes = new Set<string>()
  /** Set by `close()`: file-watcher events no longer start refreshes once the dev server closed. */
  #closed = false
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
    this.#projectsRoots = [...new Set([options.projectsRoot, realPathOf(options.projectsRoot)])]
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
      if (!this.#slots.has(info.id))
        this.#slots.set(info.id, { info, revisions: new PageRevisions() })
    }
    for (const existingId of this.#slots.keys()) {
      if (!activeIds.has(existingId)) this.#slots.delete(existingId)
    }
    this.#slotsByRoot.clear()
    for (const slot of this.#slots.values()) {
      this.#slotsByRoot.set(slot.info.root, slot)
      this.#slotsByRoot.set(realPathOf(slot.info.root), slot)
    }
  }

  /** Slot of the project whose `<projectsRoot>/<org>/<name>` folder holds `file`, if any. */
  #slotOfFile(file: string): IProjectSlot | undefined {
    for (const root of this.#projectsRoots) {
      if (!file.startsWith(`${root}/`)) continue
      /** Path segments below the projects root. */
      const segments = file.slice(root.length + 1).split('/', 2)
      /** Project folder holding the file. */
      const slot = this.#slotsByRoot.get(join(root, segments[0] ?? '', segments[1] ?? ''))
      if (slot !== undefined) return slot
    }
    return undefined
  }

  /**
   * File `source` names through the tsconfig path aliases of the project holding `importer` (as of
   * its last scan), or undefined when the importer is outside every project or no alias matches.
   */
  resolveProjectAlias(source: string, importer: string | undefined): string | undefined {
    if (importer === undefined) return undefined
    return resolveProjectAlias(
      this.#slotOfFile(importer.split('?')[0] as string)?.last?.project.aliases,
      source
    )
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

  /**
   * Returns the slot for an explicit project id, or the default project's slot when no id is given.
   * An explicit id the host has not discovered resolves to `undefined`, never to the default
   * project, so a misaddressed request cannot touch another project.
   */
  #slotById(projectId: string | undefined): IProjectSlot | undefined {
    return this.#slots.get(projectId ? projectId : this.#defaultProjectId())
  }

  /** Resolves the requested project slot from `?project=<org/name>` (defaulting to the app project). */
  #resolveSlot(url: URL): IProjectSlot | undefined {
    return this.#slotById(url.searchParams.get('project') ?? undefined)
  }

  /** Writes the coded 404 answer for a request whose project id was not discovered. */
  #sendProjectNotFound(res: ServerResponse, projectId: string | undefined): void {
    sendJson(res, 404, {
      ok: false,
      code: HostErrorCode.DEV_PROJECT_NOT_FOUND,
      error: hostErrorText.devProjectNotFound(projectId ? projectId : this.#defaultProjectId())
    })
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

  /** True when `file` is a generated file a refresh writes and pushes itself. */
  pushesOutput(file: string): boolean {
    return this.#pushedOutputs.has(file)
  }

  /** Records `written` generated files, under both their written and real paths. */
  #notePushedOutputs(written: readonly string[]): void {
    for (const file of written) {
      this.#pushedOutputs.add(file)
      this.#pushedOutputs.add(realPathOf(file))
    }
  }

  /** Executes one unqueued regeneration pass for `slot` (must be called inside `#enqueueSlot`). */
  async #runRefreshSlot(
    slot: IProjectSlot,
    server?: IViteDevServerLike,
    own: ReadonlySet<string> = NO_OWN_PAGES
  ): Promise<void> {
    if (!existsSync(slot.info.root)) return
    /** Whether the previous refresh had an active error (for overlay recovery reload). */
    const hadError = slot.lastError !== undefined
    // Read before the scan: a change landing during the scan is then seen as new next time.
    /** Page files the new state is built from. */
    const pages = readPageFiles(join(slot.info.root, 'pages'))
    try {
      slot.last = await runOne(
        slot.info.root,
        slot.info.outDir,
        this.#dev,
        String(++this.#version),
        this.#options.target,
        server === undefined ? undefined : serverPluginLoader(server)
      )
      slot.revisions.commit(pages, own)
      this.#notePushedOutputs(slot.last.written)
      /**
       * Module source stamps after the scan. An edit writes its sources before its page, so a page
       * the scan read is never newer than the sources read here.
       */
      const sources = readSourceStamps(slot.info.root)
      /** Changed sources first, so a page never reaches the browser before what it reads. */
      const pushed = [...changedSources(slot.sources, sources), ...slot.last.written]
      slot.sources = sources
      await pushWrittenModules(server, invalidateWrittenModules(server, pushed), this.hotVersions)
      slot.lastError =
        slot.last.graph.problems.length > 0 ? slot.last.graph.problems.join('\n') : undefined
      /**
       * True when a rewritten `wiring.ts` exports a different set of bindings than before (for
       * example the `i18n` export appearing with the first messages unit or vanishing with the
       * last). Importers bound to the old export set cannot hot-update, so the page reloads.
       */
      const wiringExportsChanged = this.#updateWiringExports(slot)
      if (slot.lastError !== undefined) {
        server?.ws?.send({
          type: 'error',
          err: { message: slot.lastError, stack: '', plugin: 'part-codegen' }
        })
      } else if (hadError || wiringExportsChanged) {
        server?.ws?.send({ type: 'full-reload' })
      }
      if (slot.last.written.length > 0) {
        server?.config.logger.info(
          `[part:${slot.info.id}] regenerated ${slot.last.written.length} file(s)`
        )
      }
    } catch (error) {
      slot.lastError = describeRefreshError(error)
      server?.config.logger.error(`[part:${slot.info.id}] ${slot.lastError}`)
      server?.ws?.send({
        type: 'error',
        err: { message: slot.lastError, stack: '', plugin: 'part-codegen' }
      })
    }
  }

  /**
   * Tracks the export names of the slot's `wiring.ts` and returns true when a rewrite changed them.
   * The first pass only records the names from disk, whether or not it rewrote the file, because
   * the output may already hold an up-to-date `wiring.ts` from an earlier host.
   */
  #updateWiringExports(slot: IProjectSlot): boolean {
    /** Generated wiring module path of this slot. */
    const wiringPath = join(slot.info.outDir, 'wiring.ts')
    if (slot.wiringExports === undefined) {
      slot.wiringExports = readWiringExports(wiringPath)
      return false
    }
    if (slot.last === undefined || !slot.last.written.includes(wiringPath)) return false
    /** Export names before this pass. */
    const previous = slot.wiringExports
    slot.wiringExports = readWiringExports(wiringPath)
    return !sameExportNames(previous, slot.wiringExports)
  }

  /**
   * Regenerates one project slot sequentially, keeping its last working output on error. Without
   * `projectId` the default project is refreshed; an explicit id that was not discovered throws
   * `DEV_PROJECT_NOT_FOUND` and regenerates nothing.
   */
  async refreshSlot(projectId?: string, server?: IViteDevServerLike): Promise<void> {
    /** Target project slot. */
    const slot = this.#slotById(projectId)
    if (slot === undefined) {
      throw createHostError(
        HostErrorCode.DEV_PROJECT_NOT_FOUND,
        hostErrorText.devProjectNotFound(projectId ? projectId : this.#defaultProjectId())
      )
    }
    if (!existsSync(slot.info.root)) return
    await this.#enqueueSlot(slot.info.id, () => this.#runRefreshSlot(slot, server))
  }

  /** Coalesces redundant file-watcher events per slot behind any active edit or refresh task. */
  #scheduleWatcherRefresh(slot: IProjectSlot, server: IViteDevServerLike): void {
    if (this.#queuedWatcherRefreshes.has(slot.info.id)) return
    this.#queuedWatcherRefreshes.add(slot.info.id)
    void this.#enqueueSlot(slot.info.id, async () => {
      this.#queuedWatcherRefreshes.delete(slot.info.id)
      if (this.#closed) return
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

  /**
   * Stops file-watcher refreshes and resolves once every queued edit or refresh has settled, so
   * nothing writes into the projects or the output directory after the dev server closed.
   */
  async close(): Promise<void> {
    this.#closed = true
    await Promise.all(this.#slotQueues.values())
  }

  /** Handles file-watcher events inside `projectsRoot` or `pluginsRoot`. */
  handleFileChange(file: string, server: IViteDevServerLike): void {
    if (this.#closed) return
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
          sourceUrl: unitSourceUrl(u),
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
      storeShapes: project ? Object.fromEntries(project.storeShapes) : {},
      rev: slot.revisions.rev,
      unitTypes: project ? projectUnitTypes(project) : {},
      ...(project ? projectRouterState(project) : {}),
      ...(project ? projectHttpState(project) : {})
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
      this.#sendProjectNotFound(res, url.searchParams.get('project') ?? undefined)
      return
    }

    if (url.pathname === '/__part/state') {
      sendJson(res, 200, this.#buildStatePayload(slot))
      return
    }

    if (url.pathname === '/__part/rev') {
      sendJson(res, 200, { rev: slot.revisions.rev })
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

    if (url.pathname === '/__part/unit-source' && slot.last) {
      this.#sendUnitSource(res, slot, url)
      return
    }

    if (url.pathname === '/__part/open') {
      const relFile = url.searchParams.get('file') ?? ''
      sendJson(res, 200, { url: vscodeFileUrl(join(slot.info.root, relFile)) })
      return
    }

    await this.#handleWriteRequest(req, res, server, url, slot)
  }

  /**
   * Answers `GET /__part/unit-source?kind=&id=` with the unit's path, source, context type and
   * source link; a unit the project does not have is a coded 404.
   */
  #sendUnitSource(res: ServerResponse, slot: IProjectSlot, url: URL): void {
    /** Answer shared with the console workspace. */
    const answer = unitSourceAnswer(
      slot.info.root,
      slot.last!.project,
      url.searchParams.get('kind') ?? '',
      url.searchParams.get('id') ?? ''
    )
    sendJson(res, answer.status, answer.body)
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
      /** Page file written. */
      const file = join(slot.info.root, 'pages', `${pageWrite[1]}.json`)
      /** Revision the editor loaded the page at. */
      const base = baseRevision(url.searchParams.get('base'))
      /** False when the write was refused as based on an outdated page. */
      const written = await this.#enqueueSlot(slot.info.id, async () => {
        if (slot.revisions.stale(file, base)) return false
        writeFileSync(file, `${JSON.stringify(page, null, 2)}\n`)
        await this.#runRefreshSlot(slot, server, new Set([file]))
        return true
      })
      if (!written) {
        sendJson(res, 409, {
          ok: false,
          code: HostErrorCode.PAGE_CONFLICT,
          error: hostErrorText.pageConflict(pageWrite[1] as string)
        })
        return
      }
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
      /** Target project slot; an unknown explicit id never falls back to the default project. */
      const slot = this.#slotById(explicitProject)
      if (slot === undefined) {
        this.#sendProjectNotFound(res, explicitProject)
        return
      }
      const command = typeof body.command === 'string' ? body.command : ''
      const payload =
        body.payload !== null && typeof body.payload === 'object' && !Array.isArray(body.payload)
          ? (body.payload as Record<string, unknown>)
          : body
      const result = await this.#enqueueSlot(slot.info.id, async () => {
        const editRes = executeEditCommand(
          slot.info.root,
          command,
          payload,
          await editOptionsFor(slot.info.root, command, payload)
        )
        await this.#runRefreshSlot(slot, server, editedFiles(slot.info.root, editRes))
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
      this.#sendProjectNotFound(res, url.searchParams.get('project') ?? undefined)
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
    /** Target project slot (the default project when `projectId` is omitted). */
    const slot = this.#slotById(projectId)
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
    closeBundle() {
      return host.close()
    },
    hotUpdate({ file }) {
      // The refresh pushes the scripts it generates after the sources they read; a watcher update
      // for one would reach the browser first. Stylesheets and files others write into the output
      // directory keep Vite's own handling.
      return isScriptUrl(file) && host.pushesOutput(file) ? [] : undefined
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
      options.onHostReady?.({
        refreshSlot: (projectId?: string) => host.refreshSlot(projectId, server),
        getSlotState: (projectId?: string) => host.getSlotState(projectId)
      })
      attachSelfImportStampMiddleware(server, host.hotVersions)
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
          host.cleanupDevServerDiscovery()
        })
      }
      server.middlewares.use((req, res, next) => {
        const reqUrl = req.url ?? ''
        if (reqUrl === '/__part/edit' || reqUrl.startsWith('/__part/edit?')) {
          void host.handleEditRequest(req, res, server)
          return
        }
        if (reqUrl.startsWith('/__part/agent/') || reqUrl.startsWith('/__part/preview/problem')) {
          void host.handleAgentMapRequest(req, res, server)
          return
        }
        if (!reqUrl.startsWith('/__part/')) return next()
        void host.handleRequest(req, res, server)
      })
    }
  }

  /**
   * Maps specifiers through the tsconfig path aliases of the importing project, before Vite's own
   * resolver. One Vite server serves many projects, each with its own aliases, so this resolves per
   * importer instead of a global `resolve.alias`.
   */
  const aliasPlugin: IAliasPlugin = {
    name: 'part-project-aliases',
    enforce: 'pre',
    async resolveId(source, importer) {
      /** Aliased file, possibly without its extension. */
      const aliased = host.resolveProjectAlias(source, importer)
      if (aliased === undefined) return null
      /** The aliased path resolved by the rest of the chain (extensions, index files). */
      const resolved = await this.resolve?.(aliased, importer, { skipSelf: true })
      return resolved?.id ?? aliased
    }
  }

  // `codegenPlugin` stays first: callers destructure it (`const [plugin] = partCodegen(...)`);
  // `enforce: 'pre'` already runs the alias resolver ahead of Vite's own.
  return [
    codegenPlugin,
    aliasPlugin,
    ...partReactRefresh(),
    ...(partTailwind() as readonly IVitePluginLike[])
  ]
}
