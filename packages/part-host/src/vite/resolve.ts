/**
 * Shared Vite module loader and workspace/React dependency resolution helpers
 * (`@migaia/part-host/vite`). Used by `startProjectViteDevServer` (both `partom dev` and editor
 * cloud preview) without adding a static `vite` runtime dependency to `@migaia/part-host`.
 */
import { existsSync } from 'node:fs'
import { createRequire } from 'node:module'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import type { IVitePluginLike } from './plugin.ts'
import type { IViteDevServerLike } from './spa.ts'

/** Minimal structural Vite dev server instance returned by `vite.createServer`. */
export type IViteDevServerHandle = IViteDevServerLike & {
  readonly httpServer?: {
    address(): { readonly address: string; readonly port: number } | string | null
    once(event: string, listener: () => void): void
  } | null
  listen(port?: number): Promise<IViteDevServerHandle>
  close(): Promise<void>
}

/** Minimal structural `vite` module contract required by `startProjectViteDevServer`. */
export type IViteCreateServerModule = {
  readonly createServer: (config: Record<string, unknown>) => Promise<IViteDevServerHandle>
}

/** Minimal structural `vite` module contract covering both programmatic dev and production build. */
export type IViteRuntimeModule = IViteCreateServerModule & {
  readonly build: (config: Record<string, unknown>) => Promise<unknown>
}

/** Ordered Vite `resolve.alias` entry. */
export type IViteAliasEntry = {
  readonly find: string | RegExp
  readonly replacement: string
}

/** Options for `createWorkspaceDepResolverPlugin`. */
export type IWorkspaceDepResolverOptions = {
  /** Primary project directory whose `package.json` is searched first. */
  readonly projectDir: string
  /** Optional extra `package.json` anchor paths searched after `projectDir`. */
  readonly resolveAnchors?: readonly string[]
  /** When true, stubs `@migaia/part-plugin-devtools` with no-op exports for editor canvas preview. */
  readonly devtoolsNoop?: boolean
}

/** Package directory of `@migaia/part-host` (`dist/vite/resolve.js` or `src/vite/resolve.ts`). */
export const HOST_PACKAGE_DIR = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..')

/** Monorepo workspace root derived from `packages/part-host`. */
export const WORKSPACE_ROOT_DIR = resolve(HOST_PACKAGE_DIR, '..', '..')

/**
 * Workspace folder of the React target plugin. React is its peer, so React and ReactDOM resolve
 * from here when the project itself does not install them; dev, build and eject share this anchor.
 */
export const REACT_PLUGIN_DIR = join(WORKSPACE_ROOT_DIR, 'packages', 'part-plugin-react')

/** Virtual module id for no-op devtools stubbing in editor preview mode. */
const DEVTOOLS_NOOP_VIRTUAL_ID = '\0part-preview-devtools-noop'

/** No-op ESM module source replacing `@migaia/part-plugin-devtools` in editor canvas previews. */
const DEVTOOLS_NOOP_SOURCE = [
  'export function PartomDevtoolsProvider(props) { return props?.children ?? null }',
  'export function DevtoolsProvider(props) { return props?.children ?? null }',
  'export function createDevtoolsController() { return { record() {}, snapshot() { return {} } } }',
  'export const partomDevtoolsPlugin = { name: "devtools", providers: [] }'
].join('\n')

/** Finds the nearest ancestor directory containing an installed `node_modules/vite/package.json`. */
function findInstalledViteDir(startDir: string): string | undefined {
  /** Current directory cursor walking upward from `startDir`. */
  let cur = resolve(startDir)
  for (let depth = 0; depth < 8; depth += 1) {
    if (existsSync(join(cur, 'node_modules', 'vite', 'package.json'))) return cur
    /** Parent directory of `cur`. */
    const parent = dirname(cur)
    if (parent === cur) break
    cur = parent
  }
  return undefined
}

/** Loads Vite's programmatic module (`build` + `createServer`) from `projectDir` or workspace root. */
export function loadViteModule(projectDir: string): IViteRuntimeModule {
  /** Candidate directories that already have `node_modules/vite` installed on disk. */
  const installedDirs = [
    findInstalledViteDir(projectDir),
    findInstalledViteDir(WORKSPACE_ROOT_DIR),
    findInstalledViteDir(HOST_PACKAGE_DIR)
  ].filter((dir): dir is string => dir !== undefined)
  /** Candidate `createRequire` anchor paths in priority order (never triggering Bun auto-install). */
  const anchors = [
    ...new Set(installedDirs.map((dir) => join(dir, 'package.json'))),
    import.meta.url
  ]
  /** Last resolution error rethrown when every anchor fails. */
  let lastError: unknown
  for (const anchor of anchors) {
    try {
      /** Anchor-bound Node require function. */
      const req = createRequire(anchor)
      return req('vite') as IViteRuntimeModule
    } catch (error) {
      lastError = error
    }
  }
  throw lastError
}

/** Loads Vite's programmatic `createServer` API from `projectDir`, workspace root, or host module. */
export function loadViteCreateServer(projectDir: string): IViteCreateServerModule {
  return loadViteModule(projectDir)
}

/** Resolves a package directory (`react` / `react-dom`) from project or workspace anchors. */
function resolvePackageDir(
  pkgName: string,
  projectDir: string,
  extraAnchors: readonly string[]
): string | undefined {
  /** Candidate `package.json` anchor paths. */
  const anchors = [
    join(projectDir, 'package.json'),
    ...extraAnchors,
    join(REACT_PLUGIN_DIR, 'package.json'),
    join(WORKSPACE_ROOT_DIR, 'package.json')
  ]
  for (const anchor of anchors) {
    if (!existsSync(anchor)) continue
    try {
      /** Anchor-bound Node require function. */
      const req = createRequire(anchor)
      return dirname(req.resolve(`${pkgName}/package.json`))
    } catch {
      // Try next anchor.
    }
  }
  return undefined
}

/** Builds exact-match Vite `resolve.alias` entries so React and ReactDOM never duplicate. */
export function buildReactDedupeAliases(
  projectDir: string,
  extraAnchors: readonly string[] = []
): readonly IViteAliasEntry[] {
  /** Ordered alias list returned to Vite `resolve.alias`. */
  const aliases: IViteAliasEntry[] = []
  /** Resolved `react` package root directory. */
  const reactDir = resolvePackageDir('react', projectDir, extraAnchors)
  /** Resolved `react-dom` package root directory. */
  const reactDomDir = resolvePackageDir('react-dom', projectDir, extraAnchors)
  if (reactDir !== undefined) {
    aliases.push(
      { find: /^react\/jsx-dev-runtime$/, replacement: join(reactDir, 'jsx-dev-runtime.js') },
      { find: /^react\/jsx-runtime$/, replacement: join(reactDir, 'jsx-runtime.js') },
      { find: /^react$/, replacement: join(reactDir, 'index.js') }
    )
  }
  if (reactDomDir !== undefined) {
    aliases.push(
      { find: /^react-dom\/client$/, replacement: join(reactDomDir, 'client.js') },
      { find: /^react-dom$/, replacement: join(reactDomDir, 'index.js') }
    )
  }
  return aliases
}

/** Stateful resolver for `@migaia/*` workspace packages, generated `dist/*.ts` paths, and theme CSS. */
class WorkspaceDepResolver {
  /** Active `createRequire` instances ordered from most specific to workspace root. */
  readonly #anchors: readonly NodeRequire[]
  /** Whether `@migaia/part-plugin-devtools` imports are stubbed out. */
  readonly #devtoolsNoop: boolean
  /** Canonical `@migaia/part-plugin-shadcn/src/theme.css` path. */
  readonly #shadcnThemeCss: string
  /**
   * `@migaia/part-host` browser export (`dist/browser.js`), the module a browser build picks. It is
   * this package's own file, so it is returned even while a rebuild has cleaned `dist/`: the Node
   * entry would pull native parsers into the browser and leave the preview blank.
   */
  readonly #hostBrowserJs: string
  /** Canonical `@migaia/part-plugin-dom/dist/index.js` path. */
  readonly #domPluginJs: string
  /** Canonical `@migaia/part-runtime/dist/index.js` path. */
  readonly #runtimeJs: string
  /** `package.json` of the single `react` copy browser modules share, when resolvable. */
  readonly #reactAnchor: string | undefined
  /** `package.json` of the single `react-dom` copy browser modules share, when resolvable. */
  readonly #reactDomAnchor: string | undefined

  /** Collects existing `package.json` anchors and workspace target paths. */
  constructor(options: IWorkspaceDepResolverOptions) {
    /** Candidate anchor paths before filtering for existence. */
    const anchorFiles = [
      join(options.projectDir, 'package.json'),
      ...(options.resolveAnchors ?? []),
      join(WORKSPACE_ROOT_DIR, 'apps', 'part-editor', 'package.json'),
      join(WORKSPACE_ROOT_DIR, 'packages', 'part-plugin-shadcn', 'package.json'),
      join(WORKSPACE_ROOT_DIR, 'packages', 'part-plugin-graphics', 'package.json'),
      join(WORKSPACE_ROOT_DIR, 'packages', 'part-plugin-query-tanstack', 'package.json'),
      join(WORKSPACE_ROOT_DIR, 'package.json')
    ]
    /** Deduplicated active require functions. */
    const seen = new Set<string>()
    /** Resolved require list. */
    const active: NodeRequire[] = []
    for (const file of anchorFiles) {
      if (seen.has(file) || !existsSync(file)) continue
      seen.add(file)
      active.push(createRequire(file))
    }
    this.#anchors = active
    this.#devtoolsNoop = options.devtoolsNoop === true
    this.#shadcnThemeCss = join(
      WORKSPACE_ROOT_DIR,
      'packages',
      'part-plugin-shadcn',
      'src',
      'theme.css'
    )
    this.#hostBrowserJs = join(HOST_PACKAGE_DIR, 'dist', 'browser.js')
    this.#domPluginJs = join(WORKSPACE_ROOT_DIR, 'packages', 'part-plugin-dom', 'dist', 'index.js')
    this.#runtimeJs = join(WORKSPACE_ROOT_DIR, 'packages', 'part-runtime', 'dist', 'index.js')
    this.#reactAnchor = packageJsonOf(
      resolvePackageDir('react', options.projectDir, options.resolveAnchors ?? [])
    )
    this.#reactDomAnchor = packageJsonOf(
      resolvePackageDir('react-dom', options.projectDir, options.resolveAnchors ?? [])
    )
  }

  /**
   * Returns the importer a browser `react` / `react-dom` specifier (or subpath) is re-resolved
   * from, so every module shares one copy. Server-side graphs and other specifiers get undefined:
   * they keep bare specifiers, which Vite externalizes for `ssrLoadModule`.
   */
  reactAnchorFor(source: string, isSsr: boolean): string | undefined {
    if (isSsr) return undefined
    if (source === 'react-dom' || source.startsWith('react-dom/')) return this.#reactDomAnchor
    if (source === 'react' || source.startsWith('react/')) return this.#reactAnchor
    return undefined
  }

  /** Resolves one module specifier during Vite's `resolveId` hook. */
  resolveId(source: string, importer: string | undefined, isSsr: boolean): string | null {
    if (source === '@migaia/part-plugin-shadcn/theme.css' && existsSync(this.#shadcnThemeCss)) {
      return this.#shadcnThemeCss
    }
    if (isSsr) return null
    if (
      this.#devtoolsNoop &&
      (source === '@migaia/part-plugin-devtools' ||
        source.startsWith('@migaia/part-plugin-devtools/'))
    ) {
      return DEVTOOLS_NOOP_VIRTUAL_ID
    }
    if (source === '@migaia/part-host') return this.#hostBrowserJs
    if (
      source.includes('part-host/') &&
      source.endsWith('/browser/index.ts') &&
      existsSync(this.#domPluginJs)
    ) {
      return this.#domPluginJs
    }
    if (
      source.includes('part-host/') &&
      source.endsWith('/core/index.ts') &&
      existsSync(this.#runtimeJs)
    ) {
      return this.#runtimeJs
    }
    if (importer !== undefined && source.includes('/dist/') && source.endsWith('.ts')) {
      /** Emitted `.js` path corresponding to a relative `dist/.../*.ts` import. */
      const candidate = resolve(dirname(importer), source).replace(/\.ts$/, '.js')
      if (existsSync(candidate)) return candidate
    }
    if (!source.startsWith('@migaia/')) return null
    for (const req of this.#anchors) {
      try {
        /** Resolved absolute path on disk. */
        const hit = req.resolve(source)
        if (typeof hit === 'string' && hit.startsWith('/')) return hit
      } catch {
        // Try next anchor.
      }
    }
    return null
  }

  /** Loads virtual module source for stubbed devtools when enabled. */
  load(id: string): string | null {
    if (this.#devtoolsNoop && id === DEVTOOLS_NOOP_VIRTUAL_ID) return DEVTOOLS_NOOP_SOURCE
    return null
  }
}

/** Options Vite passes to a `resolveId` hook (`ssr`, `scan`, `isEntry`, `custom`, ...). */
type IResolveHookOptions = { readonly ssr?: boolean } & Readonly<Record<string, unknown>>

/** Subset of Vite's `resolveId` hook context used by the workspace resolver plugin. */
type IResolveHookContext = {
  readonly environment?: { readonly name?: string }
  readonly resolve?: (
    source: string,
    importer: string | undefined,
    options: IResolveHookOptions & { readonly skipSelf: boolean }
  ) => Promise<unknown>
}

/** Returns `<dir>/package.json`, or undefined when `dir` is undefined. */
function packageJsonOf(dir: string | undefined): string | undefined {
  return dir === undefined ? undefined : join(dir, 'package.json')
}

/**
 * Creates a Vite `enforce: 'pre'` plugin resolving `@migaia/*` workspace packages, generated
 * `dist/*.ts` specifiers, shadcn `theme.css`, and optional devtools no-op stubbing.
 */
export function createWorkspaceDepResolverPlugin(
  options: IWorkspaceDepResolverOptions
): IVitePluginLike & {
  readonly enforce: 'pre'
  readonly resolveId: (
    this: IResolveHookContext,
    source: string,
    importer?: string,
    resolveOpts?: IResolveHookOptions
  ) => string | null | Promise<unknown>
} {
  /** Shared stateful resolver backing this plugin instance. */
  const resolver = new WorkspaceDepResolver(options)
  return {
    name: 'part-workspace-dep-resolver',
    enforce: 'pre',
    resolveId(source, importer, resolveOpts) {
      /** True when Vite is resolving a server-side (`ssrLoadModule`) graph. */
      const isSsr = this.environment?.name === 'ssr' || resolveOpts?.ssr === true
      /** Importer that pins a browser React specifier to the shared copy. */
      const reactAnchor = resolver.reactAnchorFor(source, isSsr)
      // Vite resolves the bare specifier itself, so its dep optimizer still serves the
      // pre-bundled ESM copy instead of React's raw CommonJS entry.
      if (reactAnchor !== undefined && reactAnchor !== importer && this.resolve !== undefined) {
        return this.resolve(source, reactAnchor, { ...resolveOpts, skipSelf: true })
      }
      return resolver.resolveId(source, importer, isSsr)
    },
    load(id) {
      return resolver.load(id)
    }
  }
}
