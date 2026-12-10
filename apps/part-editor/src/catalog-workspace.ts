/**
 * Server-mode catalog workspace manager for `EditorServer`: materializes any catalog project tree
 * (plus sibling workspace libraries) into an isolated temp workspace, runs the single shared Vite
 * dev pipeline (`startProjectViteDevServer` + `ViteDevServerPool` from `@migaia/part-host/vite`)
 * with React Fast Refresh and Tailwind v4 HMR at `/__preview/`, serves `/__part/*`, and syncs
 * editable project writes back to `PUT /t/:t/w/:w/p/:p/tree` with rollback on push failure.
 */
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  realpathSync,
  rmSync,
  symlinkSync,
  writeFileSync
} from 'node:fs'
import { createHash } from 'node:crypto'
import { tmpdir } from 'node:os'
import { dirname, join, relative, resolve } from 'node:path'
import type { IEditorBinding } from '@migaia/part-contract/commands'
import {
  buildDefineTemplate,
  checkProject,
  createStore,
  createUnit,
  editOptionsFor,
  executeEditCommand,
  extractDefineMetadata,
  extractUnitMessageCatalogs,
  HostErrorCode,
  LAYOUT_PAGE_PREFIX,
  PROJECT_CONFIG_FILE,
  literal,
  openLayoutTreePage,
  projectHttpState,
  projectRouterState,
  projectUnitTypes,
  removeUnit,
  rewriteConfig,
  unitSourceAnswer,
  unitSourceUrl,
  UNIT_KIND_TO_FOLDER,
  writeLayoutTreeRoot,
  type IGraph,
  type IProject
} from '@migaia/part-host'
import {
  startProjectViteDevServer,
  ViteDevServerPool,
  type IRunningProjectViteDevServer,
  type IViteDevServerPoolOptions
} from '@migaia/part-host/vite'
import { reactTarget } from '@migaia/part-plugin-react'
import { writePreviewRuntimeEntries } from './catalog-workspace-preview.ts'
import { editBackupPaths, pageSourcePath } from './edit-backup.ts'
import { editResponseMeta } from './edit-response.ts'
import type { CatalogLink, ICatalogAnswer } from './forward.ts'
import { PREVIEW_PREFIX, ServerText } from './text.ts'

/** Pattern matching relative sibling library paths like `'../ui-lib'` in `part.config.ts`. */
const SIBLING_LIB_PATTERN = /['"]\.\.\/([a-zA-Z0-9._-]+)['"]/g

/** Pattern validating kebab-case page and metadata unit identifiers. */
const SLUG_PATTERN = /^[a-z0-9][a-z0-9-]*$/

/** WebSocket endpoint path used by Vite HMR inside the `/__preview/` base. */
export const PREVIEW_HMR_WS_PATH = '/__vite_hmr'

/** Hop-by-hop response headers stripped when proxying Vite HTTP responses to the browser. */
const STRIPPED_PROXY_HEADERS = new Set([
  'content-length',
  'transfer-encoding',
  'content-encoding',
  'set-cookie'
])

/**
 * Headers a preview request passes on to the slot's Vite server: only `referer`, from which the
 * host tells Vite's HMR client fetching a hot update apart from an ordinary import.
 */
function previewRequestHeaders(request: Request): Headers {
  /** Headers sent upstream. */
  const headers = new Headers()
  /** Page or module that made the request. */
  const referer = request.headers.get('referer')
  if (referer !== null) headers.set('referer', referer)
  return headers
}

/** Resolves the canonical project-relative file path for a metadata unit kind and kebab-case id. */
function unitPathFor(kind: string, id: string): string | null {
  if (kind === 'part') return `parts/${id}/index.tsx`
  /** Plural directory name for `kind`. */
  const dir = UNIT_KIND_TO_FOLDER[kind]
  return dir === undefined ? null : `${dir}/${id}.ts`
}

/**
 * Source of a new metadata-tree layout unit written from the editor's layout designer: the config
 * literal only, no code (the layout file holds no functions).
 */
function layoutUnitSource(config: Readonly<Record<string, unknown>>): string {
  return `import { defineLayout } from '@migaia/part-host'\n\nexport default defineLayout(${literal(config)})\n`
}

/** Tree listing entry returned by `GET /t/:t/w/:w/p/:p/tree`. */
type ITreeEntry = {
  readonly path: string
  readonly hash: string
  readonly size: number
}

/** One materialized catalog project workspace backed by a live Vite dev server. */
/** Code of a refused page write based before another author changed the page (HTTP 409). */
const PAGE_CONFLICT = 'PAGE_CONFLICT'

/**
 * Requests the catalog answers for the editor, by local path, to their catalog route: presence
 * notes the editor and its preview post, and the undo of one revision.
 */
const PRESENCE_POSTS: ReadonlyMap<string, string> = new Map([
  ['/__part/agent/focus', 'agent/focus'],
  ['/__part/agent/viewing', 'agent/viewing'],
  ['/__part/preview/problem', 'preview/problem'],
  ['/__part/changes/undo', 'tree/undo']
])

/**
 * Feeds the editor reads from the catalog, by local path, to their catalog route: presence read
 * from a cursor, and the latest changes with their author.
 */
const PRESENCE_READS: ReadonlyMap<string, string> = new Map([
  ['/__part/agent/activity', 'agent/activity'],
  ['/__part/preview/problems', 'preview/problems'],
  ['/__part/changes', 'tree/changes']
])

/**
 * `body` with a `page` under the editor's preview proxy (`/__preview/orders`) named by its app
 * route (`/orders`): the agent matches problems to the project's routes, not to this proxy.
 */
function appRoutePage(body: Readonly<Record<string, unknown>>): Readonly<Record<string, unknown>> {
  if (typeof body.page !== 'string' || !body.page.startsWith(`${PREVIEW_PREFIX}/`)) return body
  return { ...body, page: body.page.slice(PREVIEW_PREFIX.length) }
}

/** Hex SHA-256 of UTF-8 `text`, the digest the catalog tree names blobs by. */
function sha256Hex(text: string): string {
  return createHash('sha256').update(text, 'utf8').digest('hex')
}

/**
 * True when a write of `relPath` by `session` based on revision `base` would erase a change another
 * author made after it: the catalog (an agent) or another person on this server. The session's own
 * changes never conflict. A write without a numeric base (local tools) is not checked.
 */
function staleBase(
  slot: IWorkspaceSlot,
  relPath: string,
  base: string | null,
  session: string
): boolean {
  if (base === null || base === '') return false
  /** Base revision the editor loaded the page at. */
  const baseRev = Number(base)
  if (!Number.isFinite(baseRev)) return false
  /** Last change of the path. */
  const change = slot.changes.get(relPath)
  return change !== undefined && change.by !== session && change.rev > baseRev
}

/** Last change of one workspace path: revision and pushing session (null: synced from catalog). */
type IPathChange = { readonly rev: number; readonly by: string | null }

type IWorkspaceSlot = {
  readonly key: string
  readonly binding: IEditorBinding
  readonly wsRoot: string
  readonly projectsRoot: string
  readonly projectDir: string
  readonly outDir: string
  readonly projectOutDir: string
  readonly title: string
  readonly readOnly: boolean
  readonly fileHashes: Map<string, string>
  /**
   * Last change of each path: its revision and the catalog session that pushed it through this
   * server (null for a change synced from the catalog, such as an agent edit). A whole page write
   * based before another author's change is refused instead of erasing it.
   */
  readonly changes: Map<string, IPathChange>
  readonly devServer: IRunningProjectViteDevServer
  readonly close: () => Promise<void>
  writeChain: Promise<void>
  rev: number
  project?: IProject
  graph?: IGraph
  lastError?: string
}

/**
 * Links every entry from `sourceDir` into `targetDir` without overwriting existing entries,
 * recursing one level into `@scope` directories so scoped plugin deps merge cleanly.
 */
function mergeNodeModulesDir(sourceDir: string, targetDir: string): void {
  if (!existsSync(sourceDir)) return
  mkdirSync(targetDir, { recursive: true })
  for (const entry of readdirSync(sourceDir, { withFileTypes: true })) {
    const srcPath = join(sourceDir, entry.name)
    const dstPath = join(targetDir, entry.name)
    if (entry.name.startsWith('@') && entry.isDirectory()) {
      mergeNodeModulesDir(srcPath, dstPath)
      continue
    }
    if (!existsSync(dstPath)) {
      symlinkSync(srcPath, dstPath, 'dir')
    }
  }
}

/**
 * Populates a temp workspace `node_modules` directory by merging `apps/part-editor/node_modules`
 * with workspace `@migaia/*` packages and runtime dependencies installed under
 * `part-plugin-<name>`.
 */
function populateWorkspaceNodeModules(
  wsNodeModules: string,
  editorNodeModules: string,
  packagesDir: string
): void {
  mergeNodeModulesDir(editorNodeModules, wsNodeModules)
  if (!existsSync(packagesDir)) return
  /** `@migaia` scope directory inside `wsNodeModules`. */
  const migaiaScopeDir = join(wsNodeModules, '@migaia')
  mkdirSync(migaiaScopeDir, { recursive: true })
  for (const pkg of readdirSync(packagesDir, { withFileTypes: true })) {
    if (!pkg.isDirectory()) continue
    const pkgDir = join(packagesDir, pkg.name)
    const dstPkg = join(migaiaScopeDir, pkg.name)
    if (!existsSync(dstPkg) && existsSync(join(pkgDir, 'package.json'))) {
      symlinkSync(pkgDir, dstPkg, 'dir')
    }
    if (pkg.name.startsWith('part-plugin-')) {
      mergeNodeModulesDir(join(pkgDir, 'node_modules'), wsNodeModules)
    }
  }
}

/** Extracts unique relative sibling library project ids referenced from `part.config.ts`. */
function extractSiblingLibIds(configPath: string): readonly string[] {
  if (!existsSync(configPath)) return []
  /** Raw `part.config.ts` source text. */
  const text = readFileSync(configPath, 'utf8')
  /** Unique sibling ids in appearance order. */
  const ids = new Set<string>()
  for (const match of text.matchAll(SIBLING_LIB_PATTERN)) {
    const id = match[1]
    if (id !== undefined && id.length > 0 && id !== '.' && id !== '..') ids.add(id)
  }
  return [...ids]
}

/** Finds a page node recursively by id (used by `/__part/node-code`). */
function findNodeById(
  node: { readonly id: string; readonly children?: readonly unknown[] },
  targetId: string
): unknown {
  if (node.id === targetId) return node
  if (!Array.isArray(node.children)) return undefined
  for (const child of node.children) {
    if (child !== null && typeof child === 'object' && 'id' in child) {
      const hit = findNodeById(
        child as { readonly id: string; readonly children?: readonly unknown[] },
        targetId
      )
      if (hit !== undefined) return hit
    }
  }
  return undefined
}

/** Parses `GET /t/:t/w/:w/p/:p/tree` JSON response into `{ rev, files }`. */
function parseTreeResponse(body: unknown): {
  readonly rev: number
  readonly files: readonly ITreeEntry[]
} | null {
  if (body === null || typeof body !== 'object') return null
  const raw = body as {
    readonly rev?: unknown
    readonly files?: unknown
    readonly output?: { readonly rev?: unknown; readonly files?: unknown }
  }
  const source = raw.output ?? raw
  if (typeof source.rev !== 'number' || !Array.isArray(source.files)) return null
  const files: ITreeEntry[] = []
  for (const item of source.files) {
    if (
      item !== null &&
      typeof item === 'object' &&
      typeof (item as ITreeEntry).path === 'string' &&
      typeof (item as ITreeEntry).hash === 'string'
    ) {
      files.push(item as ITreeEntry)
    }
  }
  return { rev: source.rev, files }
}

/** Escapes HTML special characters before interpolating any string into an HTML document. */
function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;')
}

/** Builds the synthesized Vite `index.html` for a catalog preview workspace. */
function buildPreviewIndexHtml(title: string, entryRelPath: string): string {
  /** Theme sync script mirroring parent editor `data-theme` into the preview iframe. */
  const themeSync =
    '(function(){window.process=window.process||{env:{NODE_ENV:"development"},emitWarning:function(){}};try{var p=window.parent&&window.parent.document&&window.parent.document.documentElement;var t=p&&p.dataset.theme;if(t){document.documentElement.dataset.theme=t;document.documentElement.classList.toggle("dark",t==="dark")}}catch(e){}})()'
  /** POSIX-normalized relative entry URL inside `wsRoot`. */
  const entrySrc = `./${entryRelPath.replaceAll('\\', '/')}`
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>${escapeHtml(title)}</title><script>${themeSync}</script><style>html,body{margin:0;min-height:100%;background:var(--background);color:var(--foreground);font-family:system-ui,sans-serif}[data-testid="partom-devtools-toggle"],[data-testid="partom-devtools-panel"]{display:none!important}</style></head><body><div id="app"></div><script type="module" src="${entrySrc}"></script></body></html>\n`
}

/** Captures pre-edit raw bytes (`null` when absent) for rollback if catalog `treePush` fails. */
function snapshotFiles(
  projectDir: string,
  relPaths: readonly string[]
): Map<string, Buffer | null> {
  /** Map from project-relative path to its original file bytes (or `null` if newly created). */
  const backup = new Map<string, Buffer | null>()
  for (const rel of relPaths) {
    if (backup.has(rel)) continue
    /** Absolute file path inside `projectDir`. */
    const abs = join(projectDir, rel)
    backup.set(rel, existsSync(abs) ? readFileSync(abs) : null)
  }
  return backup
}

/** Restores pre-edit file bytes on disk after a failed catalog `treePush`. */
function restoreSnapshot(projectDir: string, backup: ReadonlyMap<string, Buffer | null>): void {
  for (const [rel, bytes] of backup) {
    /** Absolute file path inside `projectDir`. */
    const abs = join(projectDir, rel)
    if (bytes === null) {
      rmSync(abs, { force: true })
    } else {
      mkdirSync(dirname(abs), { recursive: true })
      writeFileSync(abs, bytes)
    }
  }
}

/** JSON response helper. */
function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json' }
  })
}

/** Options configuring `CatalogWorkspaceManager` LRU limits and diagnostic error reporting. */
export type ICatalogWorkspaceManagerOptions = IViteDevServerPoolOptions & {
  /** Optional sink receiving caught catalog/preview errors with their original `cause`. */
  readonly onError?: (operation: string, cause: unknown) => void
}

/** HTTP status of each part-host refusal the page create and delete routes pass on. */
const PAGE_REFUSAL_STATUS: Readonly<Record<string, number>> = {
  [HostErrorCode.UNIT_EXISTS]: 409,
  [HostErrorCode.UNIT_REFERENCED]: 409,
  [HostErrorCode.EDIT_TARGET_NOT_FOUND]: 404,
  [HostErrorCode.INVALID_UNIT_ID]: 400,
  [HostErrorCode.EDIT_INVALID_COMMAND]: 400
}

/**
 * Answers a part-host refusal to create or remove page `pageId` with its HTTP status and code. An
 * existing page is named by id, not by the server file path. Rethrows any other failure.
 */
function pageRefusal(error: unknown, pageId: string): Response {
  /** Host error code, when the failure is a host refusal. */
  const code = (error as { readonly code?: unknown }).code
  /** Status mapped from the code. */
  const status = typeof code === 'string' ? PAGE_REFUSAL_STATUS[code] : undefined
  if (status === undefined) throw error
  /** Message the editor shows. */
  const message =
    code === HostErrorCode.UNIT_EXISTS ? ServerText.pageExists(pageId) : (error as Error).message
  return json({ ok: false, code, error: message }, status)
}

/** Route and title of a page create request, trimmed; blank values are left out. */
function pageConfig(body: { readonly route?: unknown; readonly title?: unknown }) {
  /** Trimmed route, when given. */
  const route = typeof body.route === 'string' ? body.route.trim() : ''
  /** Trimmed title, when given. */
  const title = typeof body.title === 'string' ? body.title.trim() : ''
  return { ...(route ? { route } : {}), ...(title ? { title } : {}) }
}

/**
 * Manages materialized catalog project workspaces backed by a bounded LRU pool of Vite dev servers
 * (`@migaia/part-host/vite`).
 */
export class CatalogWorkspaceManager {
  /** Catalog HTTP client. */
  readonly #catalog: CatalogLink
  /** Directory of `apps/part-editor` used as a dependency anchor for Vite preview servers. */
  readonly #editorDir: string
  /** Monorepo root directory for `server.fs.allow` workspace packages access. */
  readonly #repoRoot: string
  /** Bounded LRU pool of active materialized project Vite dev servers. */
  readonly #pool: ViteDevServerPool<IWorkspaceSlot>
  /** Optional error sink forwarded from `EditorServer`. */
  readonly #onError: ((operation: string, cause: unknown) => void) | undefined
  /** In-flight `ensureWorkspace` promises coalesced per project key. */
  readonly #pending = new Map<string, Promise<IWorkspaceSlot | null>>()

  /** Creates a manager bound to `catalog`, `editorDir`, and optional LRU pool/error options. */
  constructor(catalog: CatalogLink, editorDir: string, options?: ICatalogWorkspaceManagerOptions) {
    this.#catalog = catalog
    this.#editorDir = editorDir
    this.#repoRoot = resolve(editorDir, '..', '..')
    this.#pool = new ViteDevServerPool<IWorkspaceSlot>(options)
    this.#onError = options?.onError
  }

  /** Reports a caught workspace or catalog error while preserving its original `cause`. */
  #reportError(operation: string, cause: unknown): void {
    if (this.#onError !== undefined) {
      this.#onError(operation, cause)
      return
    }
    console.error(ServerText.operationFailed(`workspace.${operation}`), { cause })
  }

  /** Parses a JSON request body, reporting malformed non-empty payloads via `#reportError`. */
  async #readJsonBody(
    request: Request,
    operation: string
  ): Promise<Readonly<Record<string, unknown>>> {
    let rawText: string
    try {
      rawText = await request.text()
    } catch (error) {
      this.#reportError(`${operation}.readBody`, error)
      return {}
    }
    if (rawText.trim().length === 0) return {}
    try {
      const parsed: unknown = JSON.parse(rawText)
      return parsed !== null && typeof parsed === 'object' && !Array.isArray(parsed)
        ? (parsed as Readonly<Record<string, unknown>>)
        : {}
    } catch (error) {
      this.#reportError(`${operation}.parseJson`, error)
      return {}
    }
  }

  /** Number of currently active Vite workspace slots. */
  get activeSlotCount(): number {
    return this.#pool.size
  }

  /** Evicts any workspace slots idle past the configured threshold. */
  sweepIdle(now = Date.now()): Promise<number> {
    return this.#pool.sweepIdle(now)
  }

  /** Closes all Vite dev servers and removes all temporary materialized workspaces on shutdown. */
  async dispose(): Promise<void> {
    await this.#pool.disposeAll()
    this.#pending.clear()
  }

  /**
   * Resolves the loopback Vite origin for a project's preview WebSocket proxy, returning `null`
   * when no catalog workspace is available.
   */
  async resolvePreviewWsTarget(
    binding: IEditorBinding,
    sessionId: string,
    address: string
  ): Promise<string | null> {
    const slot = await this.ensureWorkspace(binding, sessionId, address)
    return slot === null ? null : slot.devServer.origin
  }

  /** Fetches, materializes, and starts/syncs a live Vite dev server for a catalog project. */
  async ensureWorkspace(
    binding: IEditorBinding,
    sessionId: string,
    address: string
  ): Promise<IWorkspaceSlot | null> {
    /** Cache key for this project scope. */
    const key = `${binding.tenant}/${binding.workspace}/${binding.project}`
    /** Coalesce concurrent initializations for the same project key. */
    const inflight = this.#pending.get(key)
    if (inflight !== undefined) return inflight
    const task = this.#ensureWorkspaceInner(key, binding, sessionId, address)
    this.#pending.set(key, task)
    try {
      return await task
    } finally {
      if (this.#pending.get(key) === task) this.#pending.delete(key)
    }
  }

  /** Inner workspace materialization and in-place sync logic. */
  async #ensureWorkspaceInner(
    key: string,
    binding: IEditorBinding,
    sessionId: string,
    address: string
  ): Promise<IWorkspaceSlot | null> {
    void this.#pool.sweepIdle()
    /** Remote tree listing from the catalog. */
    let treeAnswer: ICatalogAnswer
    try {
      treeAnswer = await this.#catalog.treeRead(binding, sessionId, address)
    } catch (error) {
      this.#reportError('treeRead', error)
      return null
    }
    if (treeAnswer.response.status !== 200) return null
    /** Parsed remote revision and file list. */
    const parsed = parseTreeResponse(treeAnswer.body)
    // A project created empty has no files yet; it still opens so its first page can be added.
    if (parsed === null) return null

    /** Existing warm slot in LRU pool (touches recency on hit). */
    const existing = this.#pool.get(key)
    if (existing !== undefined) {
      await this.#serializeWrite(existing, () =>
        this.#syncNewerTree(existing, parsed, sessionId, address)
      )
      return existing
    }

    /** Resolve display title & read-only flag from catalog metadata. */
    const meta = await this.#resolveProjectMeta(binding, sessionId, address)
    let title = meta.title
    const readOnly = meta.readOnly

    /**
     * Canonical temp workspace root holding `projects/<workspace>/<project>`, sibling libraries,
     * `.preview-gen/`, and `index.html`. Uses `realpathSync` so macOS `/var` -> `/private/var`
     * never shifts relative import depths.
     */
    const wsRoot = realpathSync(mkdtempSync(join(tmpdir(), 'part-editor-ws-')))
    /** `<org>/<project>` root scanned by `partCodegen`. */
    const projectsRoot = join(wsRoot, 'projects')
    /** Workspace directory hosting the project and sibling libraries. */
    const orgDir = join(projectsRoot, binding.workspace)
    /** Materialized project directory. */
    const projectDir = join(orgDir, binding.project)
    /** Root output directory passed to `partCodegen`. */
    const outDir = join(wsRoot, '.preview-gen')
    /** Concrete project generated output directory inside `outDir`. */
    const projectOutDir = join(outDir, binding.workspace, binding.project)

    /**
     * Populate `wsRoot/node_modules` with `apps/part-editor/node_modules` plus workspace plugin
     * runtime dependencies (`@tanstack/react-query`, `zustand`, `jotai`, `ahooks`, etc.) so any
     * catalog project preview resolves every enabled plugin's imports cleanly.
     */
    const wsNodeModules = join(wsRoot, 'node_modules')
    const editorNodeModules = join(this.#editorDir, 'node_modules')
    populateWorkspaceNodeModules(wsNodeModules, editorNodeModules, join(this.#repoRoot, 'packages'))

    mkdirSync(projectDir, { recursive: true })
    /** Map from relative path to content hash for incremental future syncs. */
    const fileHashes = new Map<string, string>()
    await this.#materializeFiles(binding, parsed.files, projectDir, sessionId, address, fileHashes)

    /**
     * Ensure `part.project.json` exists in the materialized temp workspace so `partCodegen`'s
     * `discoverProjects` always mounts minimal catalog projects that omit a manifest file.
     */
    const manifestPath = join(projectDir, 'part.project.json')
    if (!existsSync(manifestPath)) {
      writeFileSync(
        manifestPath,
        `${JSON.stringify({ org: binding.workspace, project: binding.project, title }, null, 2)}\n`,
        'utf8'
      )
    } else if (title === binding.project) {
      try {
        const manifest = JSON.parse(readFileSync(manifestPath, 'utf8')) as {
          readonly title?: unknown
        }
        if (typeof manifest.title === 'string' && manifest.title.trim().length > 0) {
          title = manifest.title.trim()
        }
      } catch (error) {
        this.#reportError('parseProjectManifest', error)
      }
    }

    /** Fetch any sibling workspace libraries referenced via `'../<lib>'` in `part.config.ts`. */
    const siblingIds = extractSiblingLibIds(join(projectDir, PROJECT_CONFIG_FILE))
    for (const sibId of siblingIds) {
      const sibScope = { tenant: binding.tenant, workspace: binding.workspace, project: sibId }
      let sibAnswer: ICatalogAnswer
      try {
        sibAnswer = await this.#catalog.treeRead(sibScope, sessionId, address)
      } catch (error) {
        this.#reportError('siblingTreeRead', error)
        continue
      }
      const sibParsed = sibAnswer.response.status === 200 ? parseTreeResponse(sibAnswer.body) : null
      if (sibParsed !== null && sibParsed.files.length > 0) {
        const sibDir = join(orgDir, sibId)
        mkdirSync(sibDir, { recursive: true })
        await this.#materializeFiles(sibScope, sibParsed.files, sibDir, sessionId, address)
      }
    }

    /** Canonical `<workspace>/<project>` id expected by `partCodegen`. */
    const fullProjectId = `${binding.workspace}/${binding.project}`
    /** Directories explicitly allowed by Vite `server.fs.allow` for this slot. */
    const fsAllow = [
      wsRoot,
      join(this.#repoRoot, 'packages'),
      join(this.#editorDir, 'node_modules'),
      join(this.#repoRoot, 'node_modules')
    ].filter((dir) => existsSync(dir))

    let devServer: IRunningProjectViteDevServer
    try {
      devServer = await startProjectViteDevServer({
        projectsRoot,
        outDir,
        viteRoot: wsRoot,
        target: reactTarget,
        defaultProject: fullProjectId,
        projectDir,
        base: `${PREVIEW_PREFIX}/`,
        host: '127.0.0.1',
        port: 0,
        hmr: { path: PREVIEW_HMR_WS_PATH },
        fsAllow,
        devtoolsNoop: true,
        resolveAnchors: [join(this.#editorDir, 'package.json')]
      })
    } catch (error) {
      rmSync(wsRoot, { recursive: true, force: true })
      throw error
    }

    /**
     * Resolve the actual generated output directory from `partCodegen` (which uses the manifest's
     * `org/project`, e.g. `acme/orders-app` even when copied as `shop/orders-app-copy`).
     */
    const initialSnap = devServer.getSlotState()
    const resolvedProjectOutDir = initialSnap?.outDir ?? projectOutDir
    writeFileSync(
      join(wsRoot, 'index.html'),
      buildPreviewIndexHtml(
        title,
        relative(wsRoot, join(resolvedProjectOutDir, '_preview_entry.tsx'))
      ),
      'utf8'
    )

    /** Slot stored inside the bounded LRU pool. */
    const slot: IWorkspaceSlot = {
      key,
      binding,
      wsRoot,
      projectsRoot,
      projectDir,
      outDir,
      projectOutDir: resolvedProjectOutDir,
      title,
      readOnly,
      fileHashes,
      changes: new Map(),
      devServer,
      writeChain: Promise.resolve(),
      rev: parsed.rev,
      close: async () => {
        try {
          await devServer.close()
        } catch (error) {
          this.#reportError('devServerClose', error)
        }
        rmSync(wsRoot, { recursive: true, force: true })
      }
    }

    this.#syncSlotSnapshot(slot)
    await this.#pool.set(key, slot)
    return slot
  }

  /**
   * Brings a warm slot to the catalog tree `tree`, in the slot's write order. A tree no newer than
   * the slot's revision is skipped: a page write may have landed while the tree was read, and
   * applying the older tree would put the files before that write back on disk and move the
   * revision back. A slot whose project never built still syncs at the same revision, so a failed
   * build is retried.
   */
  async #syncNewerTree(
    slot: IWorkspaceSlot,
    tree: { readonly rev: number; readonly files: readonly ITreeEntry[] },
    sessionId: string,
    address: string
  ): Promise<void> {
    if (tree.rev < slot.rev || (tree.rev === slot.rev && slot.project !== undefined)) return
    await this.#syncSlotFilesInPlace(slot, tree, sessionId, address)
    slot.rev = tree.rev
    await this.#refreshSlot(slot)
  }

  /** Incrementally syncs changed/added/deleted remote tree files into an existing warm slot. */
  async #syncSlotFilesInPlace(
    slot: IWorkspaceSlot,
    tree: { readonly rev: number; readonly files: readonly ITreeEntry[] },
    sessionId: string,
    address: string
  ): Promise<void> {
    /** Remote tree entries. */
    const files = tree.files
    /** Set of paths present in the latest remote tree. */
    const nextPaths = new Set<string>()
    for (const entry of files) {
      nextPaths.add(entry.path)
      if (slot.fileHashes.get(entry.path) === entry.hash) continue
      const bytes = await this.#catalog.treeBlob(slot.binding, entry.hash, sessionId, address)
      if (bytes === undefined) continue
      const dest = join(slot.projectDir, entry.path)
      mkdirSync(dirname(dest), { recursive: true })
      writeFileSync(dest, bytes)
      slot.fileHashes.set(entry.path, entry.hash)
      slot.changes.set(entry.path, { rev: tree.rev, by: null })
    }
    for (const existingPath of slot.fileHashes.keys()) {
      if (nextPaths.has(existingPath)) continue
      rmSync(join(slot.projectDir, existingPath), { force: true })
      slot.fileHashes.delete(existingPath)
      slot.changes.set(existingPath, { rev: tree.rev, by: null })
    }
  }

  /** Downloads and writes every tree entry blob into `targetDir`. */
  async #materializeFiles(
    scope: { readonly tenant: string; readonly workspace: string; readonly project: string },
    files: readonly ITreeEntry[],
    targetDir: string,
    sessionId: string,
    address: string,
    hashIndex?: Map<string, string>
  ): Promise<void> {
    for (const entry of files) {
      const bytes = await this.#catalog.treeBlob(scope, entry.hash, sessionId, address)
      if (bytes === undefined) continue
      const dest = join(targetDir, entry.path)
      mkdirSync(dirname(dest), { recursive: true })
      writeFileSync(dest, bytes)
      hashIndex?.set(entry.path, entry.hash)
    }
  }

  /** Resolves the project's human display title and whether the current session is read-only. */
  async #resolveProjectMeta(
    binding: IEditorBinding,
    sessionId: string,
    address: string
  ): Promise<{ readonly title: string; readonly readOnly: boolean }> {
    /** Display title falling back to project slug. */
    let title = binding.project
    /** Read-only status derived from `binding.access === 'read'` or permitted workspace commands. */
    let readOnly =
      binding.access === 'read' || (binding as { readonly readOnly?: boolean }).readOnly === true
    /** Check project display name via `org.listProjects` when available. */
    let projRes: ICatalogAnswer | undefined
    try {
      projRes = await this.#catalog.workspaceCommand(
        binding,
        'org.listProjects',
        {},
        sessionId,
        address
      )
    } catch (error) {
      this.#reportError('resolveProjectMeta.listProjects', error)
    }
    const projOutput = (
      projRes?.body as {
        readonly output?: {
          readonly items?: readonly {
            readonly id?: string
            readonly name?: string
            readonly title?: string
          }[]
          readonly projects?: readonly {
            readonly id?: string
            readonly name?: string
            readonly title?: string
          }[]
        }
      }
    )?.output
    const projList = projOutput?.items ?? projOutput?.projects
    if (Array.isArray(projList)) {
      const match = projList.find((p) => p.id === binding.project)
      if (match?.title) title = match.title
      else if (match?.name) title = match.name
    }
    /** Check write permission via `GET /t/:t/w/:w/commands`. */
    if (!readOnly) {
      let cmdRes: ICatalogAnswer | undefined
      try {
        cmdRes = await this.#catalog.workspaceCommands(binding, sessionId, address)
      } catch (error) {
        this.#reportError('resolveProjectMeta.workspaceCommands', error)
      }
      const cmds = (cmdRes?.body as { readonly commands?: readonly { readonly name?: string }[] })
        ?.commands
      if (Array.isArray(cmds) && cmds.length > 0) {
        const canWrite = cmds.some(
          (c) =>
            c.name === 'draft.save' || c.name === 'build.trigger' || c.name === 'org.createProject'
        )
        if (!canWrite) readOnly = true
      }
    }
    return { title, readOnly }
  }

  /** Syncs `slot.project`, `slot.graph`, `slot.lastError`, and incremental preview entries. */
  #syncSlotSnapshot(slot: IWorkspaceSlot): void {
    const snap = slot.devServer.getSlotState()
    slot.project = snap?.project
    slot.graph = snap?.graph
    slot.lastError = snap?.lastError
    if (slot.project !== undefined && slot.lastError === undefined) {
      writePreviewRuntimeEntries(slot.project, slot.projectOutDir)
    }
  }

  /** Runs an incremental `partCodegen` refresh inside `slot.devServer` to trigger Vite HMR. */
  async #refreshSlot(slot: IWorkspaceSlot): Promise<void> {
    await slot.devServer.refresh()
    this.#syncSlotSnapshot(slot)
    /**
     * Invalidate Vite's module graph synchronously so an immediate preview reload right after
     * `/__part/edit` never races ahead of `chokidar` and reads a stale cached transform.
     */
    slot.devServer.server.moduleGraph.invalidateAll()
  }

  /** Serializes `/__part/state` payload matching `PartCodegenHost.#buildStatePayload`. */
  #statePayload(slot: IWorkspaceSlot): Record<string, unknown> {
    const project = slot.project
    const parts: Record<string, unknown>[] = []
    const units: Record<string, unknown>[] = []
    const fragments: Record<string, unknown>[] = []
    if (project !== undefined) {
      for (const u of project.units.values()) {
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
    const projectId = `${slot.binding.workspace}/${slot.binding.project}`
    const summary = {
      id: projectId,
      org: slot.binding.workspace,
      project: slot.binding.project,
      title: slot.title,
      isStudio: false,
      previewUrl: `${PREVIEW_PREFIX}/`,
      readOnly: slot.readOnly
    }
    return {
      project: projectId,
      tenant: slot.binding.tenant,
      workspace: slot.binding.workspace,
      title: slot.title,
      readOnly: slot.readOnly,
      rev: slot.rev,
      previewUrl: `${PREVIEW_PREFIX}/`,
      projects: [summary],
      error: slot.lastError,
      graph: slot.graph ?? { nodes: [], edges: [] },
      pages: project?.pages ?? [],
      parts,
      units,
      fragments,
      storeShapes: project ? Object.fromEntries(project.storeShapes) : {},
      unitTypes: project ? projectUnitTypes(project) : {},
      ...(project ? projectRouterState(project) : {}),
      ...(project ? projectHttpState(project) : {})
    }
  }

  /**
   * Proxies `/__preview/*` HTTP requests directly to the slot's loopback Vite dev server. The
   * request's `referer` goes along: from it the host tells a hot update fetch by Vite's HMR client,
   * which gets the version that update was sent for.
   */
  async handlePreview(
    request: Request,
    url: URL,
    binding: IEditorBinding,
    sessionId: string,
    address: string
  ): Promise<Response | null> {
    const slot = await this.ensureWorkspace(binding, sessionId, address)
    if (slot === null) return null
    if (
      url.pathname === `${PREVIEW_PREFIX}/part-preview` ||
      url.pathname === `${PREVIEW_PREFIX}/part-preview.js`
    ) {
      return json({ error: ServerText.notFound }, 404)
    }
    const requestedPart = url.searchParams.get('part-preview')
    if (requestedPart !== null) {
      if (!requestedPart || !/^[a-z0-9][a-z0-9_:-]*$/i.test(requestedPart)) {
        return json({ error: 'Invalid part identifier' }, 400)
      }
      if (slot.project === undefined || !slot.project.units.has(`part:${requestedPart}`)) {
        return json({ error: 'Part not found in project' }, 404)
      }
    }
    /** Normalized preview path (`/__preview` -> `/__preview/`). */
    const targetPath = url.pathname === PREVIEW_PREFIX ? `${PREVIEW_PREFIX}/` : url.pathname
    /** Upstream Vite HTTP response. */
    let upstream: Response
    try {
      upstream = await globalThis.fetch(`${slot.devServer.origin}${targetPath}${url.search}`, {
        headers: previewRequestHeaders(request)
      })
    } catch (error) {
      this.#reportError('handlePreview.fetch', error)
      return null
    }
    /** Filtered response headers returned to the browser. */
    const headers = new Headers()
    for (const [name, value] of upstream.headers) {
      if (!STRIPPED_PROXY_HEADERS.has(name.toLowerCase())) headers.set(name, value)
    }
    return new Response(upstream.body, { status: upstream.status, headers })
  }

  /** Serves `/__part/*` studio API endpoints backed by the materialized catalog project tree. */
  async handlePartRequest(
    request: Request,
    url: URL,
    binding: IEditorBinding,
    sessionId: string,
    address: string
  ): Promise<Response> {
    const slot = await this.ensureWorkspace(binding, sessionId, address)
    if (slot === null) {
      return json({ error: 'Project tree not available in catalog' }, 404)
    }
    const projectId = `${binding.workspace}/${binding.project}`

    if (url.pathname === '/__part/projects' && request.method === 'GET') {
      return json({
        defaultProject: projectId,
        projects: [
          {
            id: projectId,
            org: binding.workspace,
            project: binding.project,
            title: slot.title,
            isStudio: false,
            previewUrl: `${PREVIEW_PREFIX}/`,
            readOnly: slot.readOnly
          }
        ]
      })
    }

    // Revision of the synced catalog tree. Answering it syncs the workspace first, so an edit by
    // another author (an agent through the catalog MCP) reaches the preview, and the editor reloads
    // its state when the revision differs from the one it holds.
    if (url.pathname === '/__part/rev' && request.method === 'GET') {
      return json({ rev: slot.rev })
    }

    if (url.pathname === '/__part/state' && request.method === 'GET') {
      return json(this.#statePayload(slot))
    }

    if (url.pathname === '/__part/check' && request.method === 'GET' && slot.project) {
      return json(checkProject(slot.project))
    }

    if (url.pathname === '/__part/node-code' && request.method === 'GET') {
      const pageId = url.searchParams.get('page') ?? ''
      const nodeId = url.searchParams.get('node') ?? ''
      if (pageId.startsWith(LAYOUT_PAGE_PREFIX)) {
        try {
          /** Layout tree addressed as page `layout:<id>`; its code is the layout source. */
          const tree = openLayoutTreePage(slot.projectDir, pageId)
          return json({
            metadata: findNodeById(tree.source.root(), nodeId),
            code: readFileSync(tree.file, 'utf8'),
            path: relative(slot.projectDir, tree.file)
          })
        } catch (error) {
          return json(
            { ok: false, error: error instanceof Error ? error.message : String(error) },
            404
          )
        }
      }
      const page = slot.project?.pages.find((p) => p.id === pageId)
      const genPath = join(slot.projectOutDir, 'pages', `${pageId}.tsx`)
      const code = existsSync(genPath) ? readFileSync(genPath, 'utf8') : ''
      return json({
        metadata: page ? findNodeById(page.root, nodeId) : undefined,
        code
      })
    }

    if (url.pathname === '/__part/unit-source' && request.method === 'GET' && slot.project) {
      /** Answer shared with the Vite dev server. */
      const answer = unitSourceAnswer(
        slot.projectDir,
        slot.project,
        url.searchParams.get('kind') ?? '',
        url.searchParams.get('id') ?? ''
      )
      return json(answer.body, answer.status)
    }

    if (url.pathname === '/__part/open' && request.method === 'GET') {
      return json({ ok: true })
    }

    // Presence lives in the catalog, where the hosted MCP reads the focus, the view and the
    // preview problems, and records the agent's calls.
    /** Catalog route of a presence note posted here. */
    const presencePost = request.method === 'POST' ? PRESENCE_POSTS.get(url.pathname) : undefined
    if (presencePost !== undefined) {
      /** Body as the editor or its preview sent it, with the preview page as its app route. */
      const payload = appRoutePage((await request.json()) as Readonly<Record<string, unknown>>)
      /** Catalog answer. */
      const answer = await this.#catalog.presencePost(
        binding,
        presencePost,
        payload,
        sessionId,
        address
      )
      return json(answer.body ?? {}, answer.response.status)
    }
    /** Catalog route of a presence feed read here. */
    const presenceRead = request.method === 'GET' ? PRESENCE_READS.get(url.pathname) : undefined
    if (presenceRead !== undefined) {
      /** Catalog answer. */
      const answer = await this.#catalog.presenceRead(
        binding,
        presenceRead,
        url.searchParams.get('after') ?? '0',
        sessionId,
        address
      )
      return json(answer.body ?? {}, answer.response.status)
    }

    if (url.pathname === '/__part/integrations' && request.method === 'GET') {
      let answer: ICatalogAnswer
      try {
        answer = await this.#catalog.integrationsList(binding, sessionId, address)
      } catch (error) {
        this.#reportError('integrationsList', error)
        return json({ items: [], derivedPackageJson: null, findings: [], upgradeOffers: [] })
      }
      return json(answer.body ?? {}, answer.response.status)
    }

    if (url.pathname === '/__part/integrations' && request.method === 'POST') {
      if (slot.readOnly) {
        return json({ ok: false, error: 'Read-only project (Demo tenant cannot be modified)' }, 403)
      }
      const payload = await this.#readJsonBody(request, 'integrationsMutate')
      let answer: ICatalogAnswer
      try {
        answer = await this.#catalog.integrationsMutate(binding, payload, sessionId, address)
      } catch (error) {
        this.#reportError('integrationsMutate', error)
        return json({ ok: false, error: 'Catalog integration request failed' }, 502)
      }
      if (answer.response.ok) {
        await this.#refreshSlot(slot)
      }
      return json(answer.body ?? {}, answer.response.status)
    }

    if (request.method === 'DELETE') {
      return this.#serializeWrite(slot, () => this.#handleDelete(url, slot, sessionId, address))
    }

    if (request.method === 'POST') {
      return this.#serializeWrite(slot, () =>
        this.#handleWrite(request, url, slot, sessionId, address)
      )
    }

    return json({ error: ServerText.notFound }, 404)
  }

  /**
   * Serializes mutating write/delete operations per slot so concurrent edits never collide on
   * `rev`.
   */
  #serializeWrite<T>(slot: IWorkspaceSlot, task: () => Promise<T>): Promise<T> {
    const next = slot.writeChain.then(task, task)
    slot.writeChain = next.then(
      () => undefined,
      () => undefined
    )
    return next
  }

  /**
   * Pushes modified/deleted relative paths to the catalog; restores `backup` on failure so disk and
   * catalog never diverge, and triggers incremental Vite HMR refresh on success. `refreshed` says
   * the workspace was already built from these files (the write check did it), so no second build.
   */
  async #pushAndRefresh(
    slot: IWorkspaceSlot,
    changedPaths: readonly string[],
    deletedPaths: readonly string[],
    backup: ReadonlyMap<string, Buffer | null>,
    sessionId: string,
    address: string,
    refreshed = false
  ): Promise<{ readonly errorResponse?: Response }> {
    /** Encoded file updates existing on disk. */
    const changes = changedPaths
      .filter((p) => existsSync(join(slot.projectDir, p)))
      .map((p) => ({ path: p, content: readFileSync(join(slot.projectDir, p), 'utf8') }))
    /** Catalog optimistic tree push response. */
    let pushRes: ICatalogAnswer
    try {
      pushRes = await this.#catalog.treePush(
        slot.binding,
        { base: slot.rev, changes, deletes: [...deletedPaths] },
        sessionId,
        address
      )
    } catch (error) {
      this.#reportError('treePush', error)
      restoreSnapshot(slot.projectDir, backup)
      return { errorResponse: json({ ok: false, error: 'Catalog push unreachable' }, 502) }
    }
    if (pushRes.response.status === 403) {
      restoreSnapshot(slot.projectDir, backup)
      return { errorResponse: json({ ok: false, error: 'Read-only project (403 Forbidden)' }, 403) }
    }
    if (!pushRes.response.ok) {
      restoreSnapshot(slot.projectDir, backup)
      return {
        errorResponse: json(
          { ok: false, error: pushRes.code ?? `Catalog push failed (${pushRes.response.status})` },
          pushRes.response.status
        )
      }
    }
    /** Next revision returned by the catalog (`{ rev }` or `{ output: { rev } }`). */
    const pushBody = pushRes.body as
      | { readonly rev?: number; readonly output?: { readonly rev?: number } }
      | undefined
    const nextRev = pushBody?.output?.rev ?? pushBody?.rev
    if (typeof nextRev === 'number') slot.rev = nextRev
    // Own writes are known by content, so the next sync does not count them as another author's.
    for (const change of changes) slot.fileHashes.set(change.path, sha256Hex(change.content))
    for (const del of deletedPaths) slot.fileHashes.delete(del)
    for (const path of [...changedPaths, ...deletedPaths])
      slot.changes.set(path, { rev: slot.rev, by: sessionId })
    // A write the check already built from these files needs no second build.
    if (!refreshed) await this.#refreshSlot(slot)
    return {}
  }

  /**
   * Checks a whole-page write before it reaches the catalog. The page body comes from the editor as
   * is, so it can name a part or unit the project does not have. Refreshes the workspace with the
   * written files; when the project had no error before and has one now, restores `backup`,
   * refreshes again and returns a `422` refusal naming the error. Returns `undefined` when the
   * write may be pushed. A project that already had an error is not judged, so a write can still
   * fix it.
   */
  async #refuseNewError(
    slot: IWorkspaceSlot,
    backup: ReadonlyMap<string, Buffer | null>
  ): Promise<Response | undefined> {
    /** Project error before the write. */
    const errorBefore = slot.lastError
    await this.#refreshSlot(slot)
    /** Project error the write introduced. */
    const introduced = errorBefore === undefined ? slot.lastError : undefined
    if (introduced === undefined) return undefined
    restoreSnapshot(slot.projectDir, backup)
    await this.#refreshSlot(slot)
    return json({ ok: false, error: introduced }, 422)
  }

  /** Handles `DELETE /__part/page/:id`, refusing to remove the last remaining page. */
  async #handleDelete(
    url: URL,
    slot: IWorkspaceSlot,
    sessionId: string,
    address: string
  ): Promise<Response> {
    if (slot.readOnly) {
      return json({ ok: false, error: 'Read-only project (Demo tenant cannot be modified)' }, 403)
    }
    /** Matched page id from `/__part/page/:id`. */
    const pageMatch = /^\/__part\/page\/([a-z0-9-]+)$/.exec(url.pathname)
    if (!pageMatch) {
      return json({ ok: false, error: 'Unsupported delete path' }, 404)
    }
    /** Target page slug. */
    const pageId = pageMatch[1] as string
    /** Relative path of the deleted page file. */
    const relPath = `pages/${pageId}.json`
    /** Pre-delete file snapshot for rollback if catalog push fails. */
    const backup = snapshotFiles(slot.projectDir, [relPath])
    try {
      await removeUnit(slot.projectDir, `page:${pageId}`)
    } catch (error) {
      return pageRefusal(error, pageId)
    }
    /** Tree push and slot refresh result. */
    const pushed = await this.#pushAndRefresh(slot, [], [relPath], backup, sessionId, address)
    if (pushed.errorResponse !== undefined) return pushed.errorResponse
    return json({
      ok: slot.lastError === undefined,
      id: pageId,
      pages: slot.project?.pages ?? [],
      error: slot.lastError,
      rev: slot.rev
    })
  }

  /**
   * Applies a page, unit, store, or edit-command mutation in place, pushes to catalog (rolling back
   * on failure), and triggers incremental Vite HMR refresh.
   */
  async #handleWrite(
    request: Request,
    url: URL,
    slot: IWorkspaceSlot,
    sessionId: string,
    address: string
  ): Promise<Response> {
    if (slot.readOnly) {
      return json({ ok: false, error: 'Read-only project (Demo tenant cannot be modified)' }, 403)
    }

    if (url.pathname === '/__part/page') {
      /** Incoming page creation payload. */
      const body = (await this.#readJsonBody(request, 'createPage')) as {
        readonly id?: unknown
        readonly route?: unknown
        readonly title?: unknown
      }
      /** Requested page id; part-host checks its form. */
      const id = typeof body.id === 'string' ? body.id : ''
      /** Files the new page may write: the page, and the starter config of a project with none. */
      const relPaths = [`pages/${id}.json`, PROJECT_CONFIG_FILE]
      /** Pre-create file snapshot for rollback if catalog push fails. */
      const backup = snapshotFiles(slot.projectDir, relPaths)
      /** Project-relative files the page creation wrote. */
      let written: string[]
      try {
        written = createUnit(slot.projectDir, {
          kind: 'page',
          id,
          config: pageConfig(body)
        }).files.map((file) => relative(slot.projectDir, file))
      } catch (error) {
        return pageRefusal(error, id)
      }
      const pushed = await this.#pushAndRefresh(slot, written, [], backup, sessionId, address)
      if (pushed.errorResponse !== undefined) return pushed.errorResponse
      return json({
        ok: slot.lastError === undefined,
        id,
        pages: slot.project?.pages ?? [],
        error: slot.lastError,
        rev: slot.rev
      })
    }

    if (url.pathname === '/__part/unit') {
      const body = (await this.#readJsonBody(request, 'createUnit')) as {
        readonly kind?: unknown
        readonly id?: unknown
        readonly source?: unknown
        readonly config?: unknown
      }
      if (typeof body.id !== 'string' || !SLUG_PATTERN.test(body.id)) {
        return json({ ok: false, error: 'Unit id must be kebab-case ([a-z0-9-])' }, 400)
      }
      if (typeof body.kind !== 'string' || body.kind.trim().length === 0) {
        return json({ ok: false, error: 'Unit kind is required' }, 400)
      }
      const kind = body.kind.trim()
      const id = body.id
      const relPath = unitPathFor(kind, id)
      if (relPath === null) {
        return json({ ok: false, error: `Unsupported unit kind: ${kind}` }, 400)
      }
      const source =
        typeof body.source === 'string' && body.source.trim().length > 0
          ? body.source
          : kind === 'layout' &&
              typeof body.config === 'object' &&
              body.config !== null &&
              !Array.isArray(body.config)
            ? layoutUnitSource(body.config as Readonly<Record<string, unknown>>)
            : buildDefineTemplate(kind, id)
      const extracted = extractDefineMetadata(source)
      if (!extracted.valid) {
        return json({ ok: false, error: extracted.error }, 400)
      }
      const absPath = join(slot.projectDir, relPath)
      if (existsSync(absPath)) {
        return json(
          { ok: false, code: HostErrorCode.UNIT_EXISTS, error: ServerText.unitExists(kind, id) },
          409
        )
      }
      const backup = snapshotFiles(slot.projectDir, [relPath])
      mkdirSync(dirname(absPath), { recursive: true })
      writeFileSync(absPath, `${source.trimEnd()}\n`)
      const pushed = await this.#pushAndRefresh(slot, [relPath], [], backup, sessionId, address)
      if (pushed.errorResponse !== undefined) return pushed.errorResponse
      return json({
        ok: slot.lastError === undefined,
        path: relPath,
        kind,
        id,
        error: slot.lastError,
        rev: slot.rev
      })
    }

    /** Relative file paths modified on disk that must be pushed back to the catalog tree. */
    const changedPaths: string[] = []
    /** Pre-edit file snapshot for rollback if catalog push fails. */
    let backup = new Map<string, Buffer | null>()

    /** `/__part/page/:id` match; a layout tree is written as page `layout:<id>`. */
    const pageMatch = /^\/__part\/page\/((?:layout(?::|%3[aA]))?[a-z0-9-]+)$/.exec(url.pathname)
    if (pageMatch) {
      const pageId = decodeURIComponent(pageMatch[1] as string)
      const body = await request.text()
      const relPath = pageSourcePath(pageId)
      if (staleBase(slot, relPath, url.searchParams.get('base'), sessionId)) {
        return json({ ok: false, code: PAGE_CONFLICT, error: ServerText.pageConflict }, 409)
      }
      backup = snapshotFiles(slot.projectDir, [relPath])
      if (pageId.startsWith(LAYOUT_PAGE_PREFIX)) {
        try {
          /** Page-shaped layout tree sent by the editor. */
          const page = JSON.parse(body) as {
            readonly root: Parameters<typeof writeLayoutTreeRoot>[2]
          }
          writeLayoutTreeRoot(slot.projectDir, pageId, page.root)
        } catch (error) {
          restoreSnapshot(slot.projectDir, backup)
          return json(
            { ok: false, error: error instanceof Error ? error.message : String(error) },
            400
          )
        }
      } else {
        const absPath = join(slot.projectDir, relPath)
        mkdirSync(dirname(absPath), { recursive: true })
        writeFileSync(absPath, body)
      }
      /** Refusal when the written page breaks the project check. */
      const refused = await this.#refuseNewError(slot, backup)
      if (refused !== undefined) return refused
      const pushed = await this.#pushAndRefresh(
        slot,
        [relPath],
        [],
        backup,
        sessionId,
        address,
        true
      )
      if (pushed.errorResponse !== undefined) {
        // The check refreshed the workspace with the page the push then restored.
        await this.#refreshSlot(slot)
        return pushed.errorResponse
      }
      return json({ ok: slot.lastError === undefined, error: slot.lastError, rev: slot.rev })
    }

    const storeMatch = /^\/__part\/store\/([a-z0-9-]+)$/.exec(url.pathname)
    if (storeMatch) {
      const storeId = storeMatch[1] as string
      const { config, create } = (await request.json()) as {
        readonly config: Record<string, unknown>
        readonly create?: boolean
      }
      const relPath = `stores/${storeId}.ts`
      backup = snapshotFiles(slot.projectDir, [relPath])
      const absPath = join(slot.projectDir, relPath)
      try {
        if (create) createStore(absPath, config)
        else rewriteConfig(absPath, config)
      } catch (error) {
        // A refused store write (unit exists, config not a literal) is the author's to correct.
        restoreSnapshot(slot.projectDir, backup)
        return json(
          { ok: false, error: error instanceof Error ? error.message : String(error) },
          400
        )
      }
      changedPaths.push(relPath)
    }

    /** Extra metadata returned by `executeEditCommand` to forward in `/__part/edit` responses. */
    let editMeta: Record<string, unknown> | undefined
    if (url.pathname === '/__part/edit') {
      const body = (await request.json()) as {
        readonly command: string
        readonly payload: Readonly<Record<string, unknown>>
      }
      /** Pre-edit page and message files backed up before executing the command. */
      const backupPaths = editBackupPaths(slot.projectDir, body.command, body.payload ?? {})
      if (backupPaths.length > 0) backup = snapshotFiles(slot.projectDir, backupPaths)
      try {
        const result = executeEditCommand(
          slot.projectDir,
          body.command,
          body.payload,
          await editOptionsFor(slot.projectDir, body.command, body.payload)
        ) as unknown as {
          readonly file: string
          readonly files?: readonly string[]
          readonly fragmentFile?: string
        }
        const filesTouched =
          Array.isArray(result.files) && result.files.length > 0
            ? result.files
            : [result.file, ...(result.fragmentFile ? [result.fragmentFile] : [])]
        for (const p of filesTouched) {
          const rel = p.startsWith(slot.projectDir) ? p.slice(slot.projectDir.length + 1) : p
          if (!changedPaths.includes(rel)) changedPaths.push(rel)
        }
        editMeta = editResponseMeta(result)
      } catch (error) {
        restoreSnapshot(slot.projectDir, backup)
        return json(
          { ok: false, error: error instanceof Error ? error.message : String(error) },
          400
        )
      }
    }

    if (changedPaths.length === 0) {
      return json({ ok: false, error: 'Unsupported write path' }, 404)
    }

    const pushed = await this.#pushAndRefresh(slot, changedPaths, [], backup, sessionId, address)
    if (pushed.errorResponse !== undefined) return pushed.errorResponse
    return json({
      ok: slot.lastError === undefined,
      error: slot.lastError,
      rev: slot.rev,
      ...editMeta
    })
  }
}
