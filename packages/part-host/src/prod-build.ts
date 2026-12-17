/**
 * Canonical production static-app builder (`@migaia/part-host`): single production build pipeline
 * shared by `partom build` and `apps/part-service` build workers.
 *
 * Scans, validates, generates production React code (`dev: false`), compiles Tailwind CSS via
 * `compileProjectTailwindCss`, and bundles into a runnable static app (`index.html` + hashed
 * `assets/*.js` & `assets/*.css`) with zero `definePart`/`defineStore`/`defineEffect` metadata.
 */
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  realpathSync,
  rmSync,
  writeFileSync
} from 'node:fs'
import { createRequire } from 'node:module'
import { tmpdir } from 'node:os'
import { dirname, extname, join, relative, resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import type { IFinding } from './check.ts'
import { compileProjectTailwindCss } from './compile-tailwind.ts'
import type { IGenerateTarget } from './emit/kit.ts'
import { createHostError, HostErrorCode } from './error-code.ts'
import { generate, generateProject } from './generate.ts'
import { projectViteAliases, type IProjectAliases } from './project-aliases.ts'
import type { IProject } from './scan.ts'
import { hostErrorText } from './text.ts'
import {
  buildReactDedupeAliases,
  loadViteModule,
  WORKSPACE_ROOT_DIR as WORKSPACE_ROOT,
  type IViteAliasEntry
} from './vite/resolve.ts'

/** Single emitted static asset produced by `buildProdStaticApp`. */
export type IProdBuildFile = {
  /** POSIX path relative to `outDir` (e.g. `'index.html'`, `'assets/index-abc123.js'`). */
  readonly path: string
  /** Raw file bytes. */
  readonly content: Uint8Array
  /** HTTP `Content-Type` header value for serving this asset. */
  readonly contentType: string
}

/** Options controlling `buildProdStaticApp`. */
export type IProdBuildOptions = {
  /** Project directory containing `part.project.json`, `pages/`, `parts/`, etc. */
  readonly projectDir: string
  /** Output directory receiving `index.html` and hashed `assets/*`. */
  readonly outDir: string
  /** Optional base URL path for emitted asset URLs (defaults to `'./'`). */
  readonly basePath?: string
  /** Optional codegen target (defaults to dynamically loading `@migaia/part-plugin-react`). */
  readonly target?: IGenerateTarget
  /** When true, runs `checkProject` in strict metadata-discipline mode. */
  readonly strict?: boolean
  /** Optional fallback HTML `<title>` when project metadata does not specify one. */
  readonly title?: string
}

/** Output returned by `buildProdStaticApp`. */
export type IProdBuildResult = {
  readonly outDir: string
  readonly files: readonly IProdBuildFile[]
  readonly indexHtmlPath: string
  readonly diagnostics: readonly IFinding[]
}

/** Static MIME type table keyed by lowercase file extension. */
const CONTENT_TYPES: Readonly<Record<string, string>> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
  '.map': 'application/json; charset=utf-8'
}

/** Escapes HTML special characters for safe `<title>` interpolation. */
export function escapeHtmlTitle(raw: string): string {
  return raw
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;')
}

/** Returns the HTTP `Content-Type` for a file path based on its extension. */
function contentTypeForPath(filePath: string): string {
  return CONTENT_TYPES[extname(filePath).toLowerCase()] ?? 'application/octet-stream'
}

/** Loads `reactTarget` from `@migaia/part-plugin-react` when caller did not pass a custom target. */
export async function loadDefaultReactTarget(projectDir: string): Promise<IGenerateTarget> {
  /** Candidate paths/specifiers to resolve `@migaia/part-plugin-react`. */
  const candidates: string[] = []
  /** Project-local `package.json` anchor checked before calling `createRequire`. */
  const projPkgJson = join(projectDir, 'package.json')
  if (existsSync(projPkgJson)) {
    try {
      const projReq = createRequire(projPkgJson)
      candidates.push(pathToFileURL(projReq.resolve('@migaia/part-plugin-react')).href)
    } catch {
      // Fall back to workspace package.
    }
  }
  const builtEntry = join(WORKSPACE_ROOT, 'packages/part-plugin-react/dist/index.js')
  if (existsSync(builtEntry)) {
    candidates.push(pathToFileURL(builtEntry).href)
  }
  for (const url of candidates) {
    const mod = (await import(url)) as { readonly reactTarget?: IGenerateTarget }
    if (mod.reactTarget !== undefined) return mod.reactTarget
  }
  throw createHostError(
    HostErrorCode.PLUGIN_NOT_FOUND,
    hostErrorText.pluginNotFound('@migaia/part-plugin-react', projectDir)
  )
}

/** Extracts a concrete file path string from a `package.json` `exports` condition entry. */
function pickExportTarget(entry: unknown): string | undefined {
  if (typeof entry === 'string') return entry
  if (entry === null || typeof entry !== 'object') return undefined
  const rec = entry as Readonly<Record<string, unknown>>
  for (const key of ['browser', 'import', 'module', 'default']) {
    const picked = pickExportTarget(rec[key])
    if (picked !== undefined) return picked
  }
  return undefined
}

/**
 * Resolves a workspace `@migaia/<pkg>[/<subpath>]` specifier directly from
 * `packages/<pkg>/package.json`.
 */
function resolveWorkspacePackageSpecifier(specifier: string): string | undefined {
  if (!specifier.startsWith('@migaia/')) return undefined
  const rest = specifier.slice('@migaia/'.length)
  const slash = rest.indexOf('/')
  const pkgName = slash >= 0 ? rest.slice(0, slash) : rest
  const subpath = slash >= 0 ? `./${rest.slice(slash + 1)}` : '.'
  const pkgDir = join(WORKSPACE_ROOT, 'packages', pkgName)
  const pkgJsonPath = join(pkgDir, 'package.json')
  if (!existsSync(pkgJsonPath)) return undefined
  const pkg = JSON.parse(readFileSync(pkgJsonPath, 'utf8')) as {
    readonly exports?: Readonly<Record<string, unknown>>
    readonly main?: string
  }
  const exp = pkg.exports
  if (exp !== undefined) {
    const direct = pickExportTarget(exp[subpath])
    if (direct !== undefined) {
      const resolved = resolve(pkgDir, direct)
      if (existsSync(resolved)) return resolved
    }
    /** Support wildcard export patterns such as `"./parts/*": "./dist/parts/*.js"`. */
    for (const [pattern, target] of Object.entries(exp)) {
      const star = pattern.indexOf('*')
      if (star < 0) continue
      const prefix = pattern.slice(0, star)
      const suffix = pattern.slice(star + 1)
      if (!subpath.startsWith(prefix) || !subpath.endsWith(suffix)) continue
      const matched = subpath.slice(prefix.length, subpath.length - suffix.length)
      const rawTarget = pickExportTarget(target)
      if (rawTarget === undefined) continue
      const candidate = resolve(pkgDir, rawTarget.replace('*', matched))
      if (existsSync(candidate)) return candidate
    }
  }
  if (subpath === '.' && typeof pkg.main === 'string') {
    const mainPath = resolve(pkgDir, pkg.main)
    if (existsSync(mainPath)) return mainPath
  }
  if (subpath !== '.') {
    const rel = subpath.slice(2)
    for (const candidate of [
      join(pkgDir, 'dist', `${rel}.js`),
      join(pkgDir, 'dist', rel, 'index.js'),
      join(pkgDir, 'src', `${rel}.ts`),
      join(pkgDir, 'src', `${rel}.tsx`),
      join(pkgDir, 'src', rel, 'index.ts'),
      join(pkgDir, 'src', rel, 'index.tsx')
    ]) {
      if (existsSync(candidate)) return candidate
    }
  }
  return undefined
}

/**
 * Builds Vite `resolve.alias` entries: exact-match React and `@migaia/part-host` entries, then the
 * project tsconfig path `projectAliases` (same files as every other host resolver).
 */
function buildProdViteAliases(
  projectDir: string,
  projectAliases: IProjectAliases | undefined
): readonly IViteAliasEntry[] {
  /** Exact-match Vite aliases reusing shared React deduplication. */
  const aliases: IViteAliasEntry[] = [...buildReactDedupeAliases(projectDir)]
  /** Browser-safe `@migaia/part-host` entry (tree-shakes `defineXXX`, zero Node.js imports). */
  const hostDefine = join(WORKSPACE_ROOT, 'packages/part-host/dist/define.js')
  if (existsSync(hostDefine)) {
    aliases.push({ find: /^@migaia\/part-host$/, replacement: hostDefine })
  }
  aliases.push(...projectViteAliases(projectAliases))
  return aliases
}

/** Minimal Rollup/Vite plugin context shape for delegating resolution with browser conditions. */
type IViteResolveContext = {
  readonly resolve: (
    source: string,
    importer?: string,
    options?: { readonly skipSelf?: boolean }
  ) => Promise<{ readonly id: string } | null>
}

/** Production browser export conditions isolated from the caller's environment (e.g. Vitest). */
const PROD_BROWSER_CONDITIONS = ['module', 'browser', 'production', 'import'] as const

/** Development browser export conditions for explicit dev app client bundles. */
const DEV_BROWSER_CONDITIONS = ['module', 'browser', 'development', 'import'] as const

/**
 * Creates the two-stage Vite resolver plugins for isolated staging builds:
 *
 * 1. `part-host-workspace-resolve` (`enforce: 'pre'`): resolves `@migaia/*` workspace packages and
 *    legacy `part-host/{browser,core}` aliases, leaving all other specifiers (including Vite
 *    virtual modules like `vite/modulepreload-polyfill`) to Vite's built-in resolvers first.
 * 2. `part-host-workspace-fallback` (normal phase, after `vite:modulepreload-polyfill` and
 *    `builtin:vite-resolve`): falls back to workspace package anchors ONLY when Vite's native
 *    resolver could not locate a bare third-party dependency from a temporary staging directory.
 */
export function createWorkspaceResolvePlugins(
  projectDir: string
): readonly Record<string, unknown>[] {
  /**
   * Ordered package.json anchors for resolving bare packages from temp build dirs. Workspace
   * packages come first: `@migaia/*` plugins resolve from the workspace, so a runtime library their
   * generated code imports must be their copy, not a project's own installed one (two copies split
   * React contexts such as the query client). The project anchor still serves its own packages.
   */
  const anchorPaths: string[] = []
  const packagesDir = join(WORKSPACE_ROOT, 'packages')
  if (existsSync(packagesDir)) {
    for (const entry of readdirSync(packagesDir, { withFileTypes: true })) {
      if (!entry.isDirectory()) continue
      const pkgJson = join(packagesDir, entry.name, 'package.json')
      if (existsSync(pkgJson)) anchorPaths.push(pkgJson)
    }
  }
  anchorPaths.push(join(projectDir, 'package.json'), join(WORKSPACE_ROOT, 'package.json'))
  const existingAnchors = anchorPaths.filter((p) => existsSync(p))
  const domDist = join(WORKSPACE_ROOT, 'packages/part-plugin-dom/dist/index.js')
  const runtimeDist = join(WORKSPACE_ROOT, 'packages/part-runtime/dist/index.js')

  /** Pre-phase workspace package and legacy subpath resolver. */
  const preWorkspaceResolve = {
    name: 'part-host-workspace-resolve',
    enforce: 'pre',
    resolveId(source: string, importer?: string): string | null {
      const normalized = source.replaceAll('\\', '/')
      const resolvedHint =
        importer !== undefined && normalized.startsWith('.')
          ? resolve(dirname(importer), normalized).replaceAll('\\', '/')
          : normalized
      if (/\/part-host\/(?:dist|src)\/browser\/index\.[tj]s$/.test(resolvedHint)) {
        if (existsSync(domDist)) return domDist
      }
      if (/\/part-host\/(?:dist|src)\/core\/index\.[tj]s$/.test(resolvedHint)) {
        if (existsSync(runtimeDist)) return runtimeDist
      }
      if (source.startsWith('@migaia/')) {
        const hit = resolveWorkspacePackageSpecifier(source)
        if (hit !== undefined) return hit
      }
      return null
    }
  }

  /** Normal-phase fallback resolving bare third-party packages from workspace anchors. */
  const fallbackWorkspaceResolve = {
    name: 'part-host-workspace-fallback',
    async resolveId(this: IViteResolveContext, source: string): Promise<string | null> {
      if (
        source.startsWith('.') ||
        source.startsWith('/') ||
        source.startsWith('\0') ||
        source.startsWith('node:') ||
        source.startsWith('vite/') ||
        source === 'react' ||
        source.startsWith('react/') ||
        source === 'react-dom' ||
        source.startsWith('react-dom/')
      ) {
        return null
      }
      for (const anchor of existingAnchors) {
        const hit = await this.resolve(source, anchor, { skipSelf: true })
        if (hit !== null) return hit.id
      }
      return null
    }
  }

  return [preWorkspaceResolve, fallbackWorkspaceResolve]
}

/** Collects extra plugin source roots and optional shadcn `theme.css` for Tailwind compilation. */
function resolveShadcnCssInputs(): {
  readonly baseCss?: string
  readonly baseDir?: string
  readonly extraRoots: readonly string[]
} {
  const shadcnRoot = join(WORKSPACE_ROOT, 'packages/part-plugin-shadcn')
  const themeCssPath = join(shadcnRoot, 'src', 'theme.css')
  if (!existsSync(themeCssPath)) {
    return { extraRoots: [] }
  }
  return {
    baseCss: readFileSync(themeCssPath, 'utf8'),
    baseDir: dirname(themeCssPath),
    extraRoots: [
      join(shadcnRoot, 'src', 'ui'),
      join(shadcnRoot, 'src', 'parts'),
      join(shadcnRoot, 'src', 'tianshu')
    ]
  }
}

/**
 * Folders of every part the project loads from a plugin or library. Their components carry their
 * own utility classes, which Tailwind only generates when it scans the part source. O(units).
 */
function externalPartRoots(project: IProject): string[] {
  /** Deduplicated part folders, in unit order. */
  const roots = new Set<string>()
  for (const unit of project.units.values()) {
    if (unit.kind === 'part' && unit.origin !== 'project') roots.add(dirname(unit.file))
  }
  return [...roots]
}

/** Collects all emitted files under `outDir` iteratively in O(files). */
function collectOutputFiles(outDir: string): IProdBuildFile[] {
  /** Collected static output files. */
  const files: IProdBuildFile[] = []
  /** Iterative directory traversal stack. */
  const stack: string[] = [outDir]
  while (stack.length > 0) {
    const dir = stack.pop()
    if (dir === undefined || !existsSync(dir)) continue
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      const fullPath = join(dir, entry.name)
      if (entry.isDirectory()) {
        stack.push(fullPath)
        continue
      }
      if (!entry.isFile()) continue
      const relPath = relative(outDir, fullPath).replaceAll('\\', '/')
      files.push({
        path: relPath,
        content: new Uint8Array(readFileSync(fullPath)),
        contentType: contentTypeForPath(relPath)
      })
    }
  }
  return files
}

/**
 * Compiles the Tailwind CSS of a production app: the classes used in `sourceRoot` (the project
 * source), `genDir` (the generated modules), the shadcn parts and every part loaded from a plugin
 * or library. Package imports resolve from `projectDir`.
 */
export async function compileProdCss(
  project: IProject,
  projectDir: string,
  sourceRoot: string,
  genDir: string
): Promise<string> {
  /** Shadcn theme and part sources. */
  const shadcnCss = resolveShadcnCssInputs()
  return compileProjectTailwindCss({
    roots: [sourceRoot, genDir, ...shadcnCss.extraRoots, ...externalPartRoots(project)],
    baseCss: shadcnCss.baseCss,
    baseDir: shadcnCss.baseDir,
    resolveFrom: projectDir
  })
}

/** HTML document of a production app: `lang` and `title` already escaped, `entry` the module URL. */
export function prodIndexHtml(lang: string, title: string, entry: string): string {
  return `<!doctype html>\n<html lang="${lang}">\n<head>\n  <meta charset="utf-8" />\n  <meta name="viewport" content="width=device-width, initial-scale=1" />\n  <title>${title}</title>\n</head>\n<body>\n  <div id="root"></div>\n  <script type="module" src="${entry}"></script>\n</body>\n</html>\n`
}

/**
 * Entry module of a production app, beside `app.css` and the generated `.generated/` folder: it
 * loads the styles, runs the declarative client boot when the target emitted `boot.ts`, sets the
 * router base from the module URL and mounts the generated `App` on `#root`.
 */
export function prodMainModule(hasBoot: boolean): string {
  /** Boot import and call. */
  const bootImport = hasBoot ? "import { bootApp } from './.generated/boot.ts'\nbootApp()\n" : ''
  return `import './app.css'\nimport { createRoot } from 'react-dom/client'\nimport { App } from './.generated/app.tsx'\n${bootImport}const mountBase = new URL('..', import.meta.url).pathname.replace(/\\/+$/, '')\n;(globalThis as Record<string, unknown>).__PART_ROUTER_BASENAME__ = mountBase\nconst el = document.getElementById('root')\nif (el !== null) createRoot(el).render(<App />)\n`
}

/** Extracts a plain literal string from an `IDocumentTitleSpec` or `IDocumentText` value. */
function literalDocText(spec: unknown): string | undefined {
  if (typeof spec === 'string' && spec.trim().length > 0) return spec.trim()
  if (spec !== null && typeof spec === 'object' && 'text' in spec) {
    const inner = (spec as { readonly text?: unknown }).text
    if (typeof inner === 'string' && inner.trim().length > 0) return inner.trim()
  }
  return undefined
}

/** Reads `part.project.json` metadata (`title`, `project`, `name`) if present in `projectDir`. */
function readProjectManifestMeta(projectDir: string): {
  readonly title?: string
  readonly project?: string
  readonly name?: string
} {
  const manifestPath = join(projectDir, 'part.project.json')
  if (!existsSync(manifestPath)) return {}
  try {
    const parsed = JSON.parse(readFileSync(manifestPath, 'utf8')) as Record<string, unknown>
    return {
      title:
        typeof parsed.title === 'string' && parsed.title.trim().length > 0
          ? parsed.title.trim()
          : undefined,
      project:
        typeof parsed.project === 'string' && parsed.project.trim().length > 0
          ? parsed.project.trim()
          : undefined,
      name:
        typeof parsed.name === 'string' && parsed.name.trim().length > 0
          ? parsed.name.trim()
          : undefined
    }
  } catch {
    return {}
  }
}

/**
 * Resolves the HTML `<title>` from explicit option, `part.project.json`, `project.config.document`,
 * or first page metadata — never from a temporary directory basename.
 */
export function resolveDocumentTitle(
  projectDir: string,
  project: IProject,
  explicitTitle: string | undefined
): string {
  if (explicitTitle !== undefined && explicitTitle.trim().length > 0) return explicitTitle.trim()
  const manifest = readProjectManifestMeta(projectDir)
  if (manifest.title !== undefined) return manifest.title
  const configTitle = literalDocText(project.config?.document?.title)
  if (configTitle !== undefined) return configTitle
  const homePage = project.pages.find((p) => p.route === '/') ?? project.pages[0]
  const pageTitle = literalDocText(homePage?.document?.title)
  if (pageTitle !== undefined) return pageTitle
  if (manifest.project !== undefined) return manifest.project
  if (manifest.name !== undefined) return manifest.name
  return 'App'
}

/**
 * Resolves `<html lang="...">` from `project.config.document.html.lang` or the project's primary
 * `messages/*.ts` `defaultLocale` (`zh` -> `zh-CN`, `en` -> `en`, or exact BCP-47 tag).
 */
export function resolveDocumentLang(project: IProject): string {
  const explicitLang = literalDocText(project.config?.document?.html?.lang)
  if (explicitLang !== undefined) return explicitLang
  for (const unit of project.units.values()) {
    if (unit.origin !== 'project' || unit.kind !== 'messages' || unit.config.kind !== 'messages') {
      continue
    }
    const raw = unit.config.defaultLocale.trim()
    if (raw.length === 0) continue
    if (raw.toLowerCase() === 'zh') return 'zh-CN'
    if (raw.toLowerCase() === 'en') return 'en'
    return raw
  }
  return 'en'
}

/**
 * Builds a Tianshu project into a standalone, runnable production static React app (`index.html` +
 * hashed `assets/*.js` and `assets/*.css`) with zero `defineXXX` metadata or dev markers.
 */
export async function buildProdStaticApp(options: IProdBuildOptions): Promise<IProdBuildResult> {
  /** Resolved real project source root (canonicalizes macOS `/var` -> `/private/var`). */
  const projectDir = realpathSync(resolve(options.projectDir))
  /** Resolved static bundle output root. */
  const outDir = resolve(options.outDir)
  /** Validated scan, graph, and contract diagnostics from the shared codegen pipeline. */
  const checked = await generateProject({
    projectDir,
    checkOnly: true,
    ...(options.strict === true ? { strict: true } : {})
  })
  const project = checked.project
  const graph = checked.graph
  const diagnostics = checked.findings

  /** Codegen target producing production React modules. */
  const target = options.target ?? (await loadDefaultReactTarget(projectDir))
  /** Temporary build staging root (canonicalized so relative imports match Rolldown paths). */
  const buildRoot = realpathSync(mkdtempSync(join(tmpdir(), 'part-prod-build-')))

  try {
    /** Emitted production generated source directory. */
    const genDir = join(buildRoot, '.generated')
    generate(project, graph, { outDir: genDir, dev: false }, target)

    writeFileSync(
      join(buildRoot, 'app.css'),
      await compileProdCss(project, projectDir, projectDir, genDir),
      'utf8'
    )

    /** Resolved HTML document `<title>` and `<html lang>` from project metadata. */
    const docTitle = escapeHtmlTitle(resolveDocumentTitle(projectDir, project, options.title))
    const docLang = escapeHtmlTitle(resolveDocumentLang(project))
    writeFileSync(
      join(buildRoot, 'index.html'),
      prodIndexHtml(docLang, docTitle, '/main.tsx'),
      'utf8'
    )
    writeFileSync(
      join(buildRoot, 'main.tsx'),
      prodMainModule(existsSync(join(genDir, 'boot.ts'))),
      'utf8'
    )

    mkdirSync(outDir, { recursive: true })
    /** Programmatic Vite bundler. */
    const vite = loadViteModule(projectDir)
    await vite.build({
      root: buildRoot,
      base: options.basePath ?? './',
      configFile: false,
      mode: 'production',
      logLevel: 'silent',
      plugins: [...createWorkspaceResolvePlugins(projectDir)],
      oxc: { jsx: { runtime: 'automatic', development: false } },
      define: { 'process.env.NODE_ENV': '"production"' },
      resolve: {
        conditions: [...PROD_BROWSER_CONDITIONS],
        alias: buildProdViteAliases(projectDir, project.aliases),
        dedupe: ['react', 'react-dom']
      },
      build: {
        outDir,
        minify: true,
        sourcemap: false,
        emptyOutDir: true
      }
    })

    /** Collected static output files for direct serving or artifact upload. */
    const files = collectOutputFiles(outDir)
    return {
      outDir,
      files,
      indexHtmlPath: join(outDir, 'index.html'),
      diagnostics
    }
  } finally {
    rmSync(buildRoot, { recursive: true, force: true })
  }
}

/** Options controlling `buildAppClientBundle` (single-entry browser client + Tailwind CSS). */
export type IAppClientBundleOptions = {
  /** Owning app root directory used to anchor Vite, React, and workspace resolution. */
  readonly appDir: string
  /** Absolute path to the client browser entrypoint (e.g. `src/client/main.tsx`). */
  readonly entry: string
  /** When true, skips minification and sets `process.env.NODE_ENV` to `"development"`. */
  readonly dev?: boolean
  /** Optional directories scanned by `compileProjectTailwindCss` to produce `css`. */
  readonly cssRoots?: readonly string[]
  /** Optional base CSS passed to `compileProjectTailwindCss`. */
  readonly baseCss?: string
  /** Optional base directory for relative `@import` resolution inside `baseCss`. */
  readonly baseDir?: string
  /** Optional package anchor path for `compileProjectTailwindCss`. */
  readonly cssResolveFrom?: string
  /** Optional extra CSS appended after the compiled Tailwind output. */
  readonly appendCss?: string
}

/** Single-file browser JS + compiled Tailwind CSS returned by `buildAppClientBundle`. */
export type IAppClientBundleResult = {
  /** Bundled browser ESM script bytes (`app.js`). */
  readonly js: Uint8Array<ArrayBuffer>
  /** Compiled Tailwind v4 CSS stylesheet (empty string when `cssRoots` is omitted). */
  readonly css: string
}

/**
 * Bundles a platform app client entrypoint (`apps/part-console`, `apps/part-editor`) and optional
 * Tailwind v4 CSS through the canonical `@migaia/part-host` Vite build pipeline shared with `partom
 * build`.
 */
export async function buildAppClientBundle(
  options: IAppClientBundleOptions
): Promise<IAppClientBundleResult> {
  /** Resolved app root directory. */
  const appDir = resolve(options.appDir)
  /** Temporary output staging directory removed in `finally`. */
  const outDir = realpathSync(mkdtempSync(join(tmpdir(), 'part-app-client-')))
  /** True when building in development mode. */
  const isDev = options.dev === true

  try {
    /** Programmatic Vite bundler shared with `buildProdStaticApp` and `partom build`. */
    const vite = loadViteModule(appDir)
    await vite.build({
      root: appDir,
      configFile: false,
      mode: isDev ? 'development' : 'production',
      logLevel: 'silent',
      plugins: [...createWorkspaceResolvePlugins(appDir)],
      oxc: { jsx: { runtime: 'automatic', development: isDev } },
      define: {
        'process.env.NODE_ENV': isDev ? '"development"' : '"production"',
        'process.env': '{}'
      },
      resolve: {
        conditions: [...(isDev ? DEV_BROWSER_CONDITIONS : PROD_BROWSER_CONDITIONS)],
        alias: buildReactDedupeAliases(appDir),
        dedupe: ['react', 'react-dom']
      },
      build: {
        outDir,
        minify: !isDev,
        sourcemap: false,
        emptyOutDir: true,
        rollupOptions: {
          input: resolve(options.entry),
          output: {
            format: 'es',
            entryFileNames: 'app.js',
            codeSplitting: false
          }
        }
      }
    })
    /** Emitted single-file browser ESM bundle bytes. */
    const js = new Uint8Array(readFileSync(join(outDir, 'app.js'))) as Uint8Array<ArrayBuffer>
    /** Compiled Tailwind CSS stylesheet when `cssRoots` is provided. */
    const css =
      options.cssRoots !== undefined && options.cssRoots.length > 0
        ? await compileProjectTailwindCss({
            roots: options.cssRoots,
            ...(options.baseCss === undefined ? {} : { baseCss: options.baseCss }),
            ...(options.baseDir === undefined ? {} : { baseDir: options.baseDir }),
            ...(options.cssResolveFrom === undefined
              ? {}
              : { resolveFrom: options.cssResolveFrom }),
            ...(options.appendCss === undefined ? {} : { appendCss: options.appendCss })
          })
        : ''
    return { js, css }
  } finally {
    rmSync(outDir, { recursive: true, force: true })
  }
}
