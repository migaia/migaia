/**
 * Server-mode catalog workspace manager for `EditorServer`: materializes any catalog project tree
 * (plus sibling workspace libraries) into an isolated temp workspace, runs `@migaia/part-host`
 * `scanProject` + `buildGraph` + `generate(reactTarget)`, builds an instant live styled preview
 * bundle at `/__preview/`, serves `/__part/*`, and syncs editable project writes back to `PUT
 * /t/:t/w/:w/p/:p/tree`.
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
import { createRequire } from 'node:module'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import type { BunPlugin } from 'bun'
import type { IEditorBinding } from '@migaia/part-contract/commands'
import {
  buildDefineTemplate,
  buildGraph,
  checkProject,
  createStore,
  executeEditCommand,
  extractDefineMetadata,
  generate,
  rewriteConfig,
  scanProject,
  type IGraph,
  type IProject
} from '@migaia/part-host'
import { reactTarget } from '@migaia/part-plugin-react'
import { compileEditorStylesheet } from './compile-css.ts'
import type { CatalogLink } from './forward.ts'
import { PREVIEW_PREFIX, PREVIEW_UNAVAILABLE_HTML } from './text.ts'

/** Pattern matching relative sibling library paths like `'../ui-lib'` in `part.config.ts`. */
const SIBLING_LIB_PATTERN = /['"]\.\.\/([a-zA-Z0-9._-]+)['"]/g
/** Pattern validating kebab-case page and metadata unit identifiers. */
const SLUG_PATTERN = /^[a-z0-9][a-z0-9-]*$/
/** Canonical project directory for each metadata unit kind supported by `POST /__part/unit`. */
const UNIT_DIR_BY_KIND: Readonly<Record<string, string>> = {
  model: 'models',
  store: 'stores',
  derive: 'derives',
  context: 'contexts',
  resource: 'resources',
  effect: 'effects',
  hook: 'hooks',
  helper: 'helpers',
  theme: 'themes',
  layout: 'layouts',
  errors: 'errors',
  messages: 'messages'
}

/** Resolves the canonical project-relative file path for a metadata unit kind and kebab-case id. */
function unitPathFor(kind: string, id: string): string | null {
  if (kind === 'part') return `parts/${id}/index.tsx`
  /** Plural directory name for `kind`. */
  const dir = UNIT_DIR_BY_KIND[kind]
  return dir === undefined ? null : `${dir}/${id}.ts`
}

/** Tree listing entry returned by `GET /t/:t/w/:w/p/:p/tree`. */
type ITreeEntry = {
  readonly path: string
  readonly hash: string
  readonly size: number
}

/** One materialized catalog project workspace cached for an active editor server. */
type IWorkspaceSlot = {
  readonly key: string
  readonly binding: IEditorBinding
  readonly wsRoot: string
  readonly projectDir: string
  readonly siblingDirs: readonly string[]
  readonly outDir: string
  readonly title: string
  readonly readOnly: boolean
  rev: number
  version: number
  project?: IProject
  graph?: IGraph
  lastError?: string
  previewJs?: Blob
  previewCss: string
  partPreviewBundles?: Map<string, Blob>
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

/** Renders the live preview HTML shell referencing `/__preview/app.css` and `/__preview/app.js`. */
function previewShellHtml(title: string, rev: number): string {
  /** Theme sync script mirroring parent editor `data-theme` into the preview iframe. */
  const themeSync =
    '(function(){try{var p=window.parent&&window.parent.document&&window.parent.document.documentElement;var t=p&&p.dataset.theme;if(t){document.documentElement.dataset.theme=t;document.documentElement.classList.toggle("dark",t==="dark")}}catch(e){}})()'
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>${escapeHtml(title)}</title><script>${themeSync}</script><link rel="stylesheet" href="${PREVIEW_PREFIX}/app.css?rev=${rev}"><style>html,body{margin:0;min-height:100%;background:var(--background);color:var(--foreground);font-family:system-ui,sans-serif}[data-testid="partom-devtools-toggle"],[data-testid="partom-devtools-panel"]{display:none!important}</style></head><body><div id="app"></div><script type="module" src="${PREVIEW_PREFIX}/app.js?rev=${rev}"></script></body></html>`
}

/** Renders the isolated single-part preview HTML shell for `/__preview/part-preview?part=<id>`. */
function partPreviewShellHtml(partId: string, rev: number): string {
  /** Theme sync script mirroring parent editor `data-theme` into the preview iframe. */
  const themeSync =
    '(function(){try{var p=window.parent&&window.parent.document&&window.parent.document.documentElement;var t=p&&p.dataset.theme;if(t){document.documentElement.dataset.theme=t;document.documentElement.classList.toggle("dark",t==="dark")}}catch(e){}})()'
  const encoded = encodeURIComponent(partId)
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>${escapeHtml(partId)}</title><script>${themeSync}</script><link rel="stylesheet" href="${PREVIEW_PREFIX}/app.css?rev=${rev}"><style>html,body{margin:0;width:100%;height:100%;display:flex;align-items:center;justify-content:center;overflow:hidden;background:var(--background);color:var(--foreground);font-family:system-ui,sans-serif;padding:8px;box-sizing:border-box}#app{display:flex;align-items:center;justify-content:center;width:100%;max-height:100%}</style></head><body><div id="app"></div><script type="module" src="${PREVIEW_PREFIX}/part-preview.js?part=${encoded}&rev=${rev}"></script></body></html>`
}

/**
 * Normalizes one legacy store/derive binding that uses `field` instead of `select` (e.g. `{ store:
 * 'filters', field: 'status' }` -> `{ store: 'filters', select: 'status' }`).
 */
function normalizeLegacyBinding(raw: unknown): {
  readonly changed: boolean
  readonly value: unknown
} {
  if (raw === null || typeof raw !== 'object' || Array.isArray(raw)) {
    return { changed: false, value: raw }
  }
  /** Record view of the binding object. */
  const rec = raw as Record<string, unknown>
  if (
    ('store' in rec || 'derive' in rec) &&
    typeof rec.select !== 'string' &&
    typeof rec.field === 'string'
  ) {
    return { changed: true, value: { ...rec, select: rec.field } }
  }
  return { changed: false, value: raw }
}

/** Recursively normalizes legacy `field` bindings on a page node tree without copying clean nodes. */
function normalizeLegacyNode(raw: unknown): { readonly changed: boolean; readonly value: unknown } {
  if (raw === null || typeof raw !== 'object' || Array.isArray(raw)) {
    return { changed: false, value: raw }
  }
  /** Record view of the page node. */
  const node = raw as Record<string, unknown>
  /** Tracks whether any nested field was rewritten. */
  let changed = false
  /** Lazily cloned node record. */
  let next: Record<string, unknown> | null = null

  if (node.bind !== null && typeof node.bind === 'object' && !Array.isArray(node.bind)) {
    /** Record view of `node.bind`. */
    const bindRec = node.bind as Record<string, unknown>
    /** Lazily cloned bind map. */
    let nextBind: Record<string, unknown> | null = null
    for (const [prop, binding] of Object.entries(bindRec)) {
      const norm = normalizeLegacyBinding(binding)
      if (norm.changed) {
        if (nextBind === null) nextBind = { ...bindRec }
        nextBind[prop] = norm.value
      }
    }
    if (nextBind !== null) {
      changed = true
      next = { ...(next ?? node), bind: nextBind }
    }
  }

  if (node.when !== undefined) {
    const normWhen = normalizeLegacyBinding(node.when)
    if (normWhen.changed) {
      changed = true
      next = { ...(next ?? node), when: normWhen.value }
    }
  }

  if (
    node.template !== null &&
    typeof node.template === 'object' &&
    !Array.isArray(node.template)
  ) {
    /** Record view of `node.template`. */
    const tpl = node.template as Record<string, unknown>
    const normRows = normalizeLegacyBinding(tpl.rows)
    const normItem = normalizeLegacyNode(tpl.item)
    if (normRows.changed || normItem.changed) {
      changed = true
      next = {
        ...(next ?? node),
        template: {
          ...tpl,
          ...(normRows.changed ? { rows: normRows.value } : {}),
          ...(normItem.changed ? { item: normItem.value } : {})
        }
      }
    }
  }

  if (Array.isArray(node.children)) {
    /** Lazily cloned children list. */
    let nextChildren: unknown[] | null = null
    for (let i = 0; i < node.children.length; i += 1) {
      const normChild = normalizeLegacyNode(node.children[i])
      if (normChild.changed) {
        if (nextChildren === null) nextChildren = [...node.children]
        nextChildren[i] = normChild.value
      }
    }
    if (nextChildren !== null) {
      changed = true
      next = { ...(next ?? node), children: nextChildren }
    }
  }

  if (node.slots !== null && typeof node.slots === 'object' && !Array.isArray(node.slots)) {
    /** Record view of `node.slots`. */
    const slotsRec = node.slots as Record<string, unknown>
    /** Lazily cloned slots map. */
    let nextSlots: Record<string, unknown> | null = null
    for (const [slotName, slotVal] of Object.entries(slotsRec)) {
      if (Array.isArray(slotVal)) {
        let nextArr: unknown[] | null = null
        for (let i = 0; i < slotVal.length; i += 1) {
          const normItem = normalizeLegacyNode(slotVal[i])
          if (normItem.changed) {
            if (nextArr === null) nextArr = [...slotVal]
            nextArr[i] = normItem.value
          }
        }
        if (nextArr !== null) {
          if (nextSlots === null) nextSlots = { ...slotsRec }
          nextSlots[slotName] = nextArr
        }
      } else {
        const normSlot = normalizeLegacyNode(slotVal)
        if (normSlot.changed) {
          if (nextSlots === null) nextSlots = { ...slotsRec }
          nextSlots[slotName] = normSlot.value
        }
      }
    }
    if (nextSlots !== null) {
      changed = true
      next = { ...(next ?? node), slots: nextSlots }
    }
  }

  return changed ? { changed: true, value: next } : { changed: false, value: raw }
}

/**
 * Normalizes legacy catalog projects before preview codegen:
 *
 * 1. Theme units defining `{ modes: { dark, light } }` without `tokens`/`default`.
 * 2. Page node bindings using `{ store, field }` instead of `{ store, select }`.
 */
function normalizeLegacyProject(project: IProject): IProject {
  /** Lazily cloned unit map populated only when a legacy theme config is encountered. */
  let nextUnits: Map<
    string,
    typeof project.units extends ReadonlyMap<string, infer U> ? U : never
  > | null = null
  for (const [key, unit] of project.units) {
    if (unit.kind !== 'theme') continue
    const cfg = unit.config as Record<string, unknown>
    const modes = cfg.modes
    if (
      cfg.tokens === undefined &&
      modes !== null &&
      typeof modes === 'object' &&
      !Array.isArray(modes)
    ) {
      if (nextUnits === null) nextUnits = new Map(project.units)
      const modeNames = Object.keys(modes as Record<string, unknown>)
      const defaultMode =
        typeof cfg.default === 'string' && cfg.default.length > 0
          ? cfg.default
          : (modeNames[0] ?? 'light')
      nextUnits.set(key, {
        ...unit,
        config: {
          ...cfg,
          kind: 'theme',
          default: defaultMode,
          tokens: modes as Readonly<Record<string, Readonly<Record<string, string>>>>
        }
      })
    }
  }

  /** Lazily cloned pages list populated only when a legacy binding is rewritten. */
  let nextPages: (typeof project.pages)[number][] | null = null
  for (let i = 0; i < project.pages.length; i += 1) {
    const page = project.pages[i]!
    const normRoot = normalizeLegacyNode(page.root)
    if (normRoot.changed) {
      if (nextPages === null) nextPages = [...project.pages]
      nextPages[i] = { ...page, root: normRoot.value as typeof page.root }
    }
  }

  if (nextUnits === null && nextPages === null) return project
  return {
    ...project,
    ...(nextUnits !== null ? { units: nextUnits } : {}),
    ...(nextPages !== null ? { pages: nextPages } : {})
  }
}

/**
 * Resolves bare workspace specifiers from fallback `package.json` anchors when a catalog project
 * imports optional plugins (e.g. `ahooks`, `rhf`, `zustand`, `jotai`, `@tanstack/react-query`) not
 * listed in `apps/part-editor/package.json`.
 */
function resolveFromAnchors(specifier: string, anchors: readonly NodeRequire[]): string | null {
  for (const req of anchors) {
    try {
      const hit = req.resolve(specifier)
      if (typeof hit === 'string' && hit.startsWith('/')) return hit
    } catch {
      // Try next anchor.
    }
  }
  return null
}

/**
 * Creates a `Bun.build` plugin for catalog preview bundles that:
 *
 * 1. Rewrites generated `dist/.../*.ts` imports (e.g. `packages/part-host/dist/browser/index.ts`) to
 *    their emitted `.js` counterparts on disk.
 * 2. Resolves optional workspace plugin packages from monorepo anchors.
 */
function createPreviewResolverPlugin(editorDir: string): BunPlugin {
  /** Monorepo root directory (`apps/part-editor` -> `../..`). */
  const repoRoot = resolve(editorDir, '..', '..')
  /** Candidate `package.json` anchor paths for `createRequire`. */
  const anchorPaths = [
    join(editorDir, 'package.json'),
    join(repoRoot, 'examples', 'product-admin', 'package.json'),
    join(repoRoot, 'packages', 'part-plugin-query-tanstack', 'package.json'),
    join(repoRoot, 'package.json')
  ]
  /** Active `createRequire` resolvers for existing anchors. */
  const anchors: NodeRequire[] = []
  for (const p of anchorPaths) {
    if (existsSync(p)) anchors.push(createRequire(p))
  }
  /** Canonical path to `@migaia/part-plugin-dom` exporting `xhrHttp`. */
  const domPluginJs = join(repoRoot, 'packages', 'part-plugin-dom', 'dist', 'index.js')
  /** Canonical path to `@migaia/part-runtime` exporting `fetchHttp`. */
  const runtimeJs = join(repoRoot, 'packages', 'part-runtime', 'dist', 'index.js')

  return {
    name: 'part-editor-preview-resolver',
    setup(build) {
      build.onResolve({ filter: /^@migaia\/part-plugin-devtools(?:\/.*)?$/ }, () => ({
        path: 'partom-devtools-noop',
        namespace: 'preview-devtools-noop'
      }))
      build.onLoad({ filter: /.*/, namespace: 'preview-devtools-noop' }, () => ({
        contents: [
          'export function PartomDevtoolsProvider(props) { return props?.children ?? null }',
          'export function DevtoolsProvider(props) { return props?.children ?? null }',
          'export function createDevtoolsController() { return { record() {}, snapshot() { return {} } } }',
          'export const partomDevtoolsPlugin = { name: "devtools", providers: [] }'
        ].join('\n'),
        loader: 'js'
      }))
      build.onResolve(
        { filter: /(?:part-host\/(?:dist|src)\/(?:browser|core)\/index\.ts|\/dist\/.*\.ts)$/ },
        (args) => {
          if (
            args.path.includes('part-host/') &&
            args.path.endsWith('/browser/index.ts') &&
            existsSync(domPluginJs)
          ) {
            return { path: domPluginJs }
          }
          if (
            args.path.includes('part-host/') &&
            args.path.endsWith('/core/index.ts') &&
            existsSync(runtimeJs)
          ) {
            return { path: runtimeJs }
          }
          const candidate = resolve(dirname(args.importer), args.path).replace(/\.ts$/, '.js')
          if (existsSync(candidate)) return { path: candidate }
          return undefined
        }
      )
      build.onResolve({ filter: /^[^./]/ }, (args) => {
        if (
          args.path.startsWith('node:') ||
          args.path.startsWith('bun:') ||
          args.path === '@migaia/part-host' ||
          args.path.startsWith('@migaia/part-host/')
        ) {
          return undefined
        }
        const hit = resolveFromAnchors(args.path, anchors)
        return hit === null ? undefined : { path: hit }
      })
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

/** Manages materialized catalog project workspaces and live preview bundles for `EditorServer`. */
export class CatalogWorkspaceManager {
  /** Catalog HTTP client. */
  readonly #catalog: CatalogLink
  /** Directory of `apps/part-editor` used to anchor Tailwind + shadcn CSS compilation. */
  readonly #editorDir: string
  /** Active workspace slots keyed by `<tenant>/<workspace>/<project>`. */
  readonly #slots = new Map<string, IWorkspaceSlot>()

  /** Creates a manager bound to `catalog` and `editorDir`. */
  constructor(catalog: CatalogLink, editorDir: string) {
    this.#catalog = catalog
    this.#editorDir = editorDir
  }

  /** Removes all temporary materialized workspaces on server shutdown. */
  dispose(): void {
    for (const slot of this.#slots.values()) {
      rmSync(slot.wsRoot, { recursive: true, force: true })
    }
    this.#slots.clear()
  }

  /** Fetches, materializes, scans, generates, and bundles a catalog project (reusing when fresh). */
  async ensureWorkspace(
    binding: IEditorBinding,
    sessionId: string,
    address: string
  ): Promise<IWorkspaceSlot | null> {
    /** Cache key for this project scope. */
    const key = `${binding.tenant}/${binding.workspace}/${binding.project}`
    /** Remote tree listing from the catalog. */
    const treeAnswer = await this.#catalog
      .treeRead(binding, sessionId, address)
      .catch(() => undefined)
    if (treeAnswer === undefined || treeAnswer.response.status !== 200) return null
    /** Parsed remote revision and file list. */
    const parsed = parseTreeResponse(treeAnswer.body)
    if (parsed === null || parsed.files.length === 0) return null

    /** Existing slot when already materialized at the same revision. */
    const existing = this.#slots.get(key)
    if (existing !== undefined && existing.rev === parsed.rev && existing.project !== undefined) {
      return existing
    }

    /** Resolve display title & read-only flag from catalog metadata. */
    const { title, readOnly } = await this.#resolveProjectMeta(binding, sessionId, address)
    /**
     * Canonical temp workspace root holding `<project>/`, sibling libraries, and `.preview-gen/`.
     * Uses `realpathSync` so macOS `/var` -> `/private/var` never shifts relative import depths.
     */
    const wsRoot = existing?.wsRoot ?? realpathSync(mkdtempSync(join(tmpdir(), 'part-editor-ws-')))
    /** Materialized project directory. */
    const projectDir = join(wsRoot, binding.project)
    /** Generated preview output directory. */
    const outDir = join(wsRoot, '.preview-gen')
    /**
     * Symlink `apps/part-editor/node_modules` into `wsRoot` so `Bun.build` resolves React &
     * workspace packages.
     */
    const wsNodeModules = join(wsRoot, 'node_modules')
    const editorNodeModules = join(this.#editorDir, 'node_modules')
    if (!existsSync(wsNodeModules) && existsSync(editorNodeModules)) {
      symlinkSync(editorNodeModules, wsNodeModules, 'dir')
    }

    rmSync(projectDir, { recursive: true, force: true })
    mkdirSync(projectDir, { recursive: true })

    await this.#materializeFiles(binding, parsed.files, projectDir, sessionId, address)

    /** Fetch any sibling workspace libraries referenced via `'../<lib>'` in `part.config.ts`. */
    const siblingIds = extractSiblingLibIds(join(projectDir, 'part.config.ts'))
    /** Materialized sibling library directories included in Tailwind CSS content scanning. */
    const siblingDirs: string[] = []
    for (const sibId of siblingIds) {
      const sibScope = { tenant: binding.tenant, workspace: binding.workspace, project: sibId }
      const sibAnswer = await this.#catalog
        .treeRead(sibScope, sessionId, address)
        .catch(() => undefined)
      const sibParsed =
        sibAnswer?.response.status === 200 ? parseTreeResponse(sibAnswer.body) : null
      if (sibParsed !== null && sibParsed.files.length > 0) {
        const sibDir = join(wsRoot, sibId)
        rmSync(sibDir, { recursive: true, force: true })
        mkdirSync(sibDir, { recursive: true })
        await this.#materializeFiles(sibScope, sibParsed.files, sibDir, sessionId, address)
        siblingDirs.push(sibDir)
      }
    }

    /** Slot object stored in cache. */
    const slot: IWorkspaceSlot = {
      key,
      binding,
      wsRoot,
      projectDir,
      siblingDirs,
      outDir,
      title,
      readOnly,
      rev: parsed.rev,
      version: (existing?.version ?? 0) + 1,
      previewCss: existing?.previewCss ?? ''
    }
    this.#slots.set(key, slot)
    await this.#rebuildSlot(slot)
    return slot
  }

  /** Downloads and writes every tree entry blob into `targetDir`. */
  async #materializeFiles(
    scope: { readonly tenant: string; readonly workspace: string; readonly project: string },
    files: readonly ITreeEntry[],
    targetDir: string,
    sessionId: string,
    address: string
  ): Promise<void> {
    for (const entry of files) {
      const bytes = await this.#catalog.treeBlob(scope, entry.hash, sessionId, address)
      if (bytes === undefined) continue
      const dest = join(targetDir, entry.path)
      mkdirSync(dirname(dest), { recursive: true })
      writeFileSync(dest, bytes)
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
    const projRes = await this.#catalog
      .workspaceCommand(binding, 'org.listProjects', {}, sessionId, address)
      .catch(() => undefined)
    const projList = (
      projRes?.body as {
        readonly output?: {
          readonly projects?: readonly {
            readonly id?: string
            readonly name?: string
            readonly title?: string
          }[]
        }
      }
    )?.output?.projects
    if (Array.isArray(projList)) {
      const match = projList.find((p) => p.id === binding.project)
      if (match?.name) title = match.name
      else if (match?.title) title = match.title
    }
    /** Check write permission via `GET /t/:t/w/:w/commands`. */
    if (!readOnly) {
      const cmdRes = await this.#catalog
        .workspaceCommands(binding, sessionId, address)
        .catch(() => undefined)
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

  /** Runs `scanProject` -> `buildGraph` -> `generate` -> live preview bundle for `slot`. */
  async #rebuildSlot(slot: IWorkspaceSlot): Promise<void> {
    slot.version += 1
    slot.partPreviewBundles?.clear()
    try {
      /** Scanned project model. */
      const project = await scanProject(slot.projectDir, String(slot.version))
      /** Compiled relationship graph. */
      const graph = buildGraph(project)
      slot.project = project
      slot.graph = graph
      slot.lastError = graph.problems.length > 0 ? graph.problems.join('\n') : undefined

      if (graph.problems.length === 0) {
        const normalizedProject = normalizeLegacyProject(project)
        rmSync(slot.outDir, { recursive: true, force: true })
        generate(normalizedProject, graph, { outDir: slot.outDir, dev: true }, reactTarget)
        const entryFile = join(slot.outDir, '_preview_entry.tsx')
        writeFileSync(
          entryFile,
          `import type { ComponentType } from 'react'\nimport { createRoot } from 'react-dom/client'\nimport { App } from './app.tsx'\nconst RootApp = App as ComponentType<{ readonly basepath?: string }>\nconst el = document.getElementById('app')\nif (el) createRoot(el).render(<RootApp basepath="${PREVIEW_PREFIX}" />)\n`
        )
        const built = await Bun.build({
          entrypoints: [entryFile],
          target: 'browser',
          format: 'esm',
          define: { 'process.env.NODE_ENV': '"development"' },
          plugins: [createPreviewResolverPlugin(this.#editorDir)]
        })
        if (built.success) {
          slot.previewJs = built.outputs[0]
        } else {
          slot.previewJs = undefined
          slot.lastError =
            built.logs.map((entry) => entry.message).join('\n') || 'Preview bundle build failed'
        }
        const compiledCss = await compileEditorStylesheet(this.#editorDir, [
          slot.projectDir,
          slot.outDir,
          ...slot.siblingDirs
        ])
        const themesCssPath = join(slot.outDir, 'themes.css')
        const themesCss = existsSync(themesCssPath) ? readFileSync(themesCssPath, 'utf8') : ''
        slot.previewCss = themesCss.length > 0 ? `${compiledCss}\n${themesCss}` : compiledCss
      }
    } catch (error) {
      if (error instanceof AggregateError && error.errors.length > 0) {
        slot.lastError = error.errors
          .map((item) => (item instanceof Error ? item.message : String(item)))
          .join('\n')
      } else {
        slot.lastError = error instanceof Error ? error.message : String(error)
      }
    }
  }

  /** Serializes `/__part/state` payload matching `PartCodegenHost.#buildStatePayload`. */
  #statePayload(slot: IWorkspaceSlot): Record<string, unknown> {
    const project = slot.project
    const parts: Record<string, unknown>[] = []
    const units: Record<string, unknown>[] = []
    const fragments: Record<string, unknown>[] = []
    if (project !== undefined) {
      for (const u of project.units.values()) {
        const entry = {
          kind: u.kind,
          id: u.id,
          localId: u.localId,
          origin: u.origin,
          ...(u.source === undefined ? {} : { source: u.source }),
          path: u.path,
          config: u.config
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
      previewUrl: `${PREVIEW_PREFIX}/`,
      projects: [summary],
      error: slot.lastError,
      graph: slot.graph ?? { nodes: [], edges: [] },
      pages: project?.pages ?? [],
      parts,
      units,
      fragments,
      storeShapes: project ? Object.fromEntries(project.storeShapes) : {}
    }
  }

  /** Serves `/__preview/*` directly from the live bundled catalog workspace. */
  async handlePreview(
    url: URL,
    binding: IEditorBinding,
    sessionId: string,
    address: string
  ): Promise<Response | null> {
    const slot = await this.ensureWorkspace(binding, sessionId, address)
    if (slot === null || slot.previewJs === undefined) return null
    if (url.pathname === `${PREVIEW_PREFIX}/app.js`) {
      return new Response(slot.previewJs, {
        headers: { 'content-type': 'text/javascript; charset=utf-8', 'cache-control': 'no-store' }
      })
    }
    if (url.pathname === `${PREVIEW_PREFIX}/app.css`) {
      return new Response(slot.previewCss, {
        headers: { 'content-type': 'text/css; charset=utf-8', 'cache-control': 'no-store' }
      })
    }
    if (url.pathname === `${PREVIEW_PREFIX}/part-preview`) {
      const partId = url.searchParams.get('part') ?? ''
      if (!partId || !/^[a-z0-9][a-z0-9_:-]*$/i.test(partId)) {
        return json({ error: 'Invalid part identifier' }, 400)
      }
      if (slot.project === undefined || !slot.project.units.has(`part:${partId}`)) {
        return json({ error: 'Part not found in project' }, 404)
      }
      return new Response(partPreviewShellHtml(partId, slot.rev), {
        headers: { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' }
      })
    }
    if (url.pathname === `${PREVIEW_PREFIX}/part-preview.js`) {
      const partId = url.searchParams.get('part') ?? ''
      if (!partId || !/^[a-z0-9][a-z0-9_:-]*$/i.test(partId)) {
        return json({ error: 'Invalid part identifier' }, 400)
      }
      if (slot.project === undefined || !slot.project.units.has(`part:${partId}`)) {
        return json({ error: 'Part not found in project' }, 404)
      }
      const blob = await this.#buildPartPreviewBundle(slot, partId)
      if (blob === null) {
        return json({ error: 'Part preview unavailable' }, 404)
      }
      return new Response(blob, {
        headers: { 'content-type': 'text/javascript; charset=utf-8', 'cache-control': 'no-store' }
      })
    }
    return new Response(previewShellHtml(slot.title, slot.rev), {
      headers: { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' }
    })
  }

  /** Bundles one project/library part with its `editor.examples[0]` inside a React ErrorBoundary. */
  async #buildPartPreviewBundle(slot: IWorkspaceSlot, partId: string): Promise<Blob | null> {
    if (!partId || slot.project === undefined) return null
    const cached = slot.partPreviewBundles?.get(partId)
    if (cached !== undefined) return cached
    const unit = slot.project.units.get(`part:${partId}`)
    if (unit === undefined) return null
    const cfg = unit.config as {
      readonly component?: string
      readonly editor?: { readonly examples?: readonly Record<string, unknown>[] }
      readonly examples?: readonly Record<string, unknown>[]
    }
    const compName =
      typeof cfg.component === 'string' && cfg.component.length > 0 ? cfg.component : ''
    if (!compName) return null
    const exampleProps = cfg.editor?.examples?.[0] ?? cfg.examples?.[0] ?? {}
    const partAbsPath = join(slot.projectDir, unit.path)
    if (!existsSync(partAbsPath)) return null
    const safeName = partId.replace(/[^a-zA-Z0-9_-]/g, '_')
    const entryFile = join(slot.outDir, `_part_preview_${safeName}.tsx`)
    const source = [
      `import { Component, type ReactNode } from 'react'`,
      `import { createRoot } from 'react-dom/client'`,
      `import * as Mod from ${JSON.stringify(partAbsPath)}`,
      `class PreviewBoundary extends Component<{ children: ReactNode }, { err: string | null }> {`,
      `  override state = { err: null as string | null }`,
      `  static getDerivedStateFromError(e: unknown) { return { err: e instanceof Error ? e.message : String(e) } }`,
      `  override render() {`,
      `    if (this.state.err) return <div data-testid="part-preview-error" style={{ fontSize: 12, color: '#ef4444', textAlign: 'center', padding: 8 }}>Error: {this.state.err}</div>`,
      `    return this.props.children`,
      `  }`,
      `}`,
      `const Comp = (Mod as Record<string, unknown>)[${JSON.stringify(compName)}] as ((p: Record<string, unknown>) => ReactNode) | undefined`,
      `const el = document.getElementById('app')`,
      `if (el && typeof Comp === 'function') {`,
      `  createRoot(el).render(<PreviewBoundary><Comp {...${JSON.stringify(exampleProps)}} /></PreviewBoundary>)`,
      `}`
    ].join('\n')
    writeFileSync(entryFile, source)
    const built = await Bun.build({
      entrypoints: [entryFile],
      target: 'browser',
      format: 'esm',
      define: { 'process.env.NODE_ENV': '"development"' },
      plugins: [createPreviewResolverPlugin(this.#editorDir)]
    })
    if (!built.success || built.outputs[0] === undefined) return null
    if (slot.partPreviewBundles === undefined) slot.partPreviewBundles = new Map()
    slot.partPreviewBundles.set(partId, built.outputs[0])
    return built.outputs[0]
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

    if (url.pathname === '/__part/state' && request.method === 'GET') {
      return json(this.#statePayload(slot))
    }

    if (url.pathname === '/__part/check' && request.method === 'GET' && slot.project) {
      return json(checkProject(slot.project))
    }

    if (url.pathname === '/__part/node-code' && request.method === 'GET') {
      const pageId = url.searchParams.get('page') ?? ''
      const nodeId = url.searchParams.get('node') ?? ''
      const page = slot.project?.pages.find((p) => p.id === pageId)
      const genPath = join(slot.outDir, 'pages', `${pageId}.tsx`)
      const code = existsSync(genPath) ? readFileSync(genPath, 'utf8') : ''
      return json({
        metadata: page ? findNodeById(page.root, nodeId) : undefined,
        code
      })
    }

    if (url.pathname === '/__part/presets' && request.method === 'GET') {
      return json({ presets: [] })
    }

    if (url.pathname === '/__part/open' && request.method === 'GET') {
      return json({ ok: true })
    }

    if (url.pathname === '/__part/agent/focus' && request.method === 'POST') {
      return json({ ok: true })
    }

    if (url.pathname === '/__part/integrations' && request.method === 'GET') {
      const answer = await this.#catalog
        .integrationsList(binding, sessionId, address)
        .catch(() => undefined)
      if (answer === undefined) {
        return json({ items: [], derivedPackageJson: null, findings: [], upgradeOffers: [] })
      }
      return json(answer.body ?? {}, answer.response.status)
    }

    if (url.pathname === '/__part/integrations' && request.method === 'POST') {
      if (slot.readOnly) {
        return json({ ok: false, error: 'Read-only project (Demo tenant cannot be modified)' }, 403)
      }
      const payload = (await request.json().catch(() => ({}))) as Readonly<Record<string, unknown>>
      const answer = await this.#catalog
        .integrationsMutate(binding, payload, sessionId, address)
        .catch(() => undefined)
      if (answer === undefined) {
        return json({ ok: false, error: 'Catalog integration request failed' }, 502)
      }
      if (answer.response.ok) {
        await this.#rebuildSlot(slot)
      }
      return json(answer.body ?? {}, answer.response.status)
    }

    if (request.method === 'DELETE') {
      return this.#handleDelete(url, slot, sessionId, address)
    }

    if (request.method === 'POST') {
      return this.#handleWrite(request, url, slot, sessionId, address)
    }

    return new Response(PREVIEW_UNAVAILABLE_HTML, { status: 404 })
  }

  /** Pushes modified/deleted relative paths to the catalog and rebuilds the preview slot. */
  async #pushAndRebuild(
    slot: IWorkspaceSlot,
    changedPaths: readonly string[],
    deletedPaths: readonly string[],
    sessionId: string,
    address: string
  ): Promise<{ readonly errorResponse?: Response }> {
    /** Encoded file updates existing on disk. */
    const changes = changedPaths
      .filter((p) => existsSync(join(slot.projectDir, p)))
      .map((p) => ({ path: p, content: readFileSync(join(slot.projectDir, p), 'utf8') }))
    /** Catalog optimistic tree push response. */
    const pushRes = await this.#catalog.treePush(
      slot.binding,
      { base: slot.rev, changes, deletes: [...deletedPaths] },
      sessionId,
      address
    )
    if (pushRes.response.status === 403) {
      return { errorResponse: json({ ok: false, error: 'Read-only project (403 Forbidden)' }, 403) }
    }
    if (!pushRes.response.ok) {
      return {
        errorResponse: json(
          { ok: false, error: pushRes.code ?? `Catalog push failed (${pushRes.response.status})` },
          pushRes.response.status
        )
      }
    }
    /** Next revision returned by the catalog. */
    const nextRev = (pushRes.body as { readonly output?: { readonly rev?: number } })?.output?.rev
    if (typeof nextRev === 'number') slot.rev = nextRev
    await this.#rebuildSlot(slot)
    return {}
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
    /** Existing pages in the scanned project. */
    const pages = slot.project?.pages ?? []
    if (!pages.some((p) => p.id === pageId)) {
      return json({ ok: false, error: `Page not found: ${pageId}` }, 404)
    }
    if (pages.length <= 1) {
      return json({ ok: false, error: 'Cannot delete the last remaining page' }, 400)
    }
    /** Relative path of the deleted page file. */
    const relPath = `pages/${pageId}.json`
    rmSync(join(slot.projectDir, relPath), { force: true })
    /** Tree push and slot rebuild result. */
    const pushed = await this.#pushAndRebuild(slot, [], [relPath], sessionId, address)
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
   * Applies a page, unit, store, or edit-command mutation locally, rebuilds preview, and pushes to
   * catalog.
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
      const body = (await request.json().catch(() => ({}))) as {
        readonly id?: unknown
        readonly route?: unknown
        readonly title?: unknown
      }
      if (typeof body.id !== 'string' || !SLUG_PATTERN.test(body.id)) {
        return json({ ok: false, error: 'Page id must be kebab-case ([a-z0-9-])' }, 400)
      }
      /** Page slug. */
      const id = body.id
      /** Normalized route path. */
      const route =
        typeof body.route === 'string' && body.route.trim().length > 0
          ? body.route.trim()
          : `/${id}`
      /** Page relative file path. */
      const relPath = `pages/${id}.json`
      /** Page absolute file path. */
      const absPath = join(slot.projectDir, relPath)
      mkdirSync(dirname(absPath), { recursive: true })
      /** Initial page JSON with a `shadcn:stack` container root. */
      const pageDoc = {
        id,
        route,
        ...(typeof body.title === 'string' && body.title.trim().length > 0
          ? { title: body.title.trim() }
          : {}),
        root: {
          id: `${id}-root`,
          part: 'shadcn:stack',
          props: { direction: 'column', gap: '4' },
          children: []
        }
      }
      writeFileSync(absPath, `${JSON.stringify(pageDoc, null, 2)}\n`)
      /** Tree push and slot rebuild result. */
      const pushed = await this.#pushAndRebuild(slot, [relPath], [], sessionId, address)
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
      /** Incoming metadata unit creation payload. */
      const body = (await request.json().catch(() => ({}))) as {
        readonly kind?: unknown
        readonly id?: unknown
        readonly source?: unknown
      }
      if (typeof body.id !== 'string' || !SLUG_PATTERN.test(body.id)) {
        return json({ ok: false, error: 'Unit id must be kebab-case ([a-z0-9-])' }, 400)
      }
      if (typeof body.kind !== 'string' || body.kind.trim().length === 0) {
        return json({ ok: false, error: 'Unit kind is required' }, 400)
      }
      /** Metadata unit kind. */
      const kind = body.kind.trim()
      /** Metadata unit slug. */
      const id = body.id
      /** Canonical project-relative file path for `(kind, id)`. */
      const relPath = unitPathFor(kind, id)
      if (relPath === null) {
        return json({ ok: false, error: `Unsupported unit kind: ${kind}` }, 400)
      }
      /** TypeScript `defineXXX(...)` source code (caller-supplied or template default). */
      const source =
        typeof body.source === 'string' && body.source.trim().length > 0
          ? body.source
          : buildDefineTemplate(kind, id)
      /** Extracted metadata validation result. */
      const extracted = extractDefineMetadata(source)
      if (!extracted.valid) {
        return json({ ok: false, error: extracted.error }, 400)
      }
      /** Absolute file path inside the materialized workspace. */
      const absPath = join(slot.projectDir, relPath)
      mkdirSync(dirname(absPath), { recursive: true })
      writeFileSync(absPath, `${source.trimEnd()}\n`)
      /** Tree push and slot rebuild result. */
      const pushed = await this.#pushAndRebuild(slot, [relPath], [], sessionId, address)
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

    const pageMatch = /^\/__part\/page\/([a-z0-9-]+)$/.exec(url.pathname)
    if (pageMatch) {
      const pageId = pageMatch[1] as string
      const body = await request.text()
      const relPath = `pages/${pageId}.json`
      const absPath = join(slot.projectDir, relPath)
      mkdirSync(dirname(absPath), { recursive: true })
      writeFileSync(absPath, body)
      changedPaths.push(relPath)
    }

    const storeMatch = /^\/__part\/store\/([a-z0-9-]+)$/.exec(url.pathname)
    if (storeMatch) {
      const storeId = storeMatch[1] as string
      const { config, create } = (await request.json()) as {
        readonly config: Record<string, unknown>
        readonly create?: boolean
      }
      const relPath = `stores/${storeId}.ts`
      const absPath = join(slot.projectDir, relPath)
      if (create) createStore(absPath, config)
      else rewriteConfig(absPath, config)
      changedPaths.push(relPath)
    }

    if (url.pathname === '/__part/edit') {
      const body = (await request.json()) as {
        readonly command: string
        readonly payload: Readonly<Record<string, unknown>>
      }
      try {
        const result = executeEditCommand(slot.projectDir, body.command, body.payload)
        const filesTouched = [result.file, ...(result.fragmentFile ? [result.fragmentFile] : [])]
        for (const p of filesTouched) {
          const rel = p.startsWith(slot.projectDir) ? p.slice(slot.projectDir.length + 1) : p
          changedPaths.push(rel)
        }
      } catch (error) {
        return json(
          { ok: false, error: error instanceof Error ? error.message : String(error) },
          400
        )
      }
    }

    if (changedPaths.length === 0) {
      return json({ ok: false, error: 'Unsupported write path' }, 404)
    }

    /** Tree push and slot rebuild result. */
    const pushed = await this.#pushAndRebuild(slot, changedPaths, [], sessionId, address)
    if (pushed.errorResponse !== undefined) return pushed.errorResponse
    return json({ ok: slot.lastError === undefined, error: slot.lastError, rev: slot.rev })
  }
}
