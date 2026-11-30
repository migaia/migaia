/**
 * Canonical production static-app builder (`@migaia/part-host`): single production build pipeline
 * shared by `partom build` and `apps/part-catalog` build workers.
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
import { checkProject, type IFinding } from './check.ts'
import { compileProjectTailwindCss } from './compile-tailwind.ts'
import type { IGenerateTarget } from './emit/kit.ts'
import { createHostError, HostErrorCode } from './error-code.ts'
import { generate } from './generate.ts'
import { buildGraph } from './graph.ts'
import { scanProject, type IProject } from './scan.ts'
import { hostErrorText } from './text.ts'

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

/** Vite programmatic build API shape used by `buildProdStaticApp`. */
type IViteBuildModule = {
  readonly build: (config: Record<string, unknown>) => Promise<unknown>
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

/** Resolves the workspace root directory containing `packages/` (when running inside the monorepo). */
const WORKSPACE_ROOT = resolve(import.meta.dirname, '../../..')

/** Escapes HTML special characters for safe `<title>` interpolation. */
function escapeHtmlTitle(raw: string): string {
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
async function loadDefaultReactTarget(projectDir: string): Promise<IGenerateTarget> {
  /** Candidate paths/specifiers to resolve `@migaia/part-plugin-react`. */
  const candidates: string[] = []
  try {
    const projReq = createRequire(join(projectDir, 'package.json'))
    candidates.push(pathToFileURL(projReq.resolve('@migaia/part-plugin-react')).href)
  } catch {
    // Fall back to workspace package.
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

/** Loads Vite's programmatic `build` API from the project or workspace root. */
function loadViteModule(projectDir: string): IViteBuildModule {
  const anchors = [
    join(projectDir, 'package.json'),
    join(WORKSPACE_ROOT, 'package.json'),
    import.meta.url
  ]
  let lastError: unknown
  for (const anchor of anchors) {
    try {
      const req = createRequire(anchor)
      return req('vite') as IViteBuildModule
    } catch (err) {
      lastError = err
    }
  }
  throw lastError
}

/** Resolves a package directory (`react` / `react-dom`) from project, plugin-react, or workspace. */
function resolvePackageDir(pkgName: string, projectDir: string): string | undefined {
  const anchors = [
    join(projectDir, 'package.json'),
    join(WORKSPACE_ROOT, 'packages/part-plugin-react/package.json'),
    join(WORKSPACE_ROOT, 'package.json')
  ]
  for (const anchor of anchors) {
    if (!existsSync(anchor)) continue
    try {
      const req = createRequire(anchor)
      return dirname(req.resolve(`${pkgName}/package.json`))
    } catch {
      // Try next anchor.
    }
  }
  return undefined
}

/** Ordered Vite exact-match alias entry. */
type IViteAlias = {
  readonly find: string | RegExp
  readonly replacement: string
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

/** Builds exact-match Vite `resolve.alias` entries for React and `@migaia/part-host`. */
function buildProdViteAliases(projectDir: string): readonly IViteAlias[] {
  /** Exact-match Vite aliases (never prefix-match subpaths). */
  const aliases: IViteAlias[] = []
  const reactDir = resolvePackageDir('react', projectDir)
  const reactDomDir = resolvePackageDir('react-dom', projectDir)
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
  /** Browser-safe `@migaia/part-host` entry (tree-shakes `defineXXX`, zero Node.js imports). */
  const hostDefine = join(WORKSPACE_ROOT, 'packages/part-host/dist/define.js')
  if (existsSync(hostDefine)) {
    aliases.push({ find: /^@migaia\/part-host$/, replacement: hostDefine })
  }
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

/**
 * Creates a Vite plugin that resolves workspace `@migaia/*` packages (including all subpath
 * exports) and delegates bare dependencies imported from temp project dirs through Vite's native
 * browser-condition resolver anchored at workspace packages (so browser entries like
 * `vega-loader.browser.js` are always selected over Node `.node.js` entries).
 */
function createWorkspaceResolvePlugin(projectDir: string): Record<string, unknown> {
  /** Ordered package.json anchors for resolving bare packages from temp build dirs. */
  const anchorPaths: string[] = [join(projectDir, 'package.json')]
  const packagesDir = join(WORKSPACE_ROOT, 'packages')
  if (existsSync(packagesDir)) {
    for (const entry of readdirSync(packagesDir, { withFileTypes: true })) {
      if (!entry.isDirectory()) continue
      const pkgJson = join(packagesDir, entry.name, 'package.json')
      if (existsSync(pkgJson)) anchorPaths.push(pkgJson)
    }
  }
  anchorPaths.push(join(WORKSPACE_ROOT, 'package.json'))
  const existingAnchors = anchorPaths.filter((p) => existsSync(p))
  const domDist = join(WORKSPACE_ROOT, 'packages/part-plugin-dom/dist/index.js')
  const runtimeDist = join(WORKSPACE_ROOT, 'packages/part-runtime/dist/index.js')
  return {
    name: 'part-host-workspace-resolve',
    enforce: 'pre',
    async resolveId(
      this: IViteResolveContext,
      source: string,
      importer?: string
    ): Promise<string | null> {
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
      if (
        source === 'react' ||
        source.startsWith('react/') ||
        source === 'react-dom' ||
        source.startsWith('react-dom/')
      ) {
        return null
      }
      if (source.startsWith('@migaia/')) {
        const hit = resolveWorkspacePackageSpecifier(source)
        if (hit !== undefined) return hit
      }
      if (
        source.startsWith('.') ||
        source.startsWith('/') ||
        source.startsWith('\0') ||
        source.startsWith('node:')
      ) {
        return null
      }
      /**
       * Let Vite resolve normally first (preserves `browser` & `module` conditions for
       * node_modules).
       */
      const nativeHit = await this.resolve(source, importer, { skipSelf: true })
      if (nativeHit !== null) return nativeHit.id
      /** Fall back to Vite's browser-condition resolver anchored at workspace packages. */
      for (const anchor of existingAnchors) {
        const hit = await this.resolve(source, anchor, { skipSelf: true })
        if (hit !== null) return hit.id
      }
      return null
    }
  }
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
function resolveDocumentTitle(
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
function resolveDocumentLang(project: IProject): string {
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
  /** Scanned project metadata and units. */
  const project = await scanProject(projectDir)
  /** Relationship graph built from scanned metadata. */
  const graph = buildGraph(project)
  if (graph.problems.length > 0) {
    throw createHostError(
      HostErrorCode.METADATA_PROBLEMS,
      hostErrorText.metadataProblems(graph.problems)
    )
  }
  /** Contract and discipline findings for this build. */
  const diagnostics = checkProject(project, { strict: options.strict === true })
  /** Blocking error findings that abort production builds. */
  const errors = diagnostics.filter((f) => f.level === 'error')
  if (errors.length > 0) {
    throw createHostError(
      HostErrorCode.METADATA_PROBLEMS,
      hostErrorText.metadataProblems(errors.map((e) => e.message))
    )
  }

  /** Codegen target producing production React modules. */
  const target = options.target ?? (await loadDefaultReactTarget(projectDir))
  /** Temporary build staging root (canonicalized so relative imports match Rolldown paths). */
  const buildRoot = realpathSync(mkdtempSync(join(tmpdir(), 'part-prod-build-')))

  try {
    /** Emitted production generated source directory. */
    const genDir = join(buildRoot, '.generated')
    generate(project, graph, { outDir: genDir, dev: false }, target)

    /** Compile canonical Tailwind CSS covering project metadata, generated files, and shadcn parts. */
    const shadcnCss = resolveShadcnCssInputs()
    const compiledCss = await compileProjectTailwindCss({
      roots: [projectDir, genDir, ...shadcnCss.extraRoots],
      baseCss: shadcnCss.baseCss,
      baseDir: shadcnCss.baseDir,
      resolveFrom: projectDir
    })
    writeFileSync(join(buildRoot, 'app.css'), compiledCss, 'utf8')

    /** Resolved HTML document `<title>` and `<html lang>` from project metadata. */
    const docTitle = escapeHtmlTitle(resolveDocumentTitle(projectDir, project, options.title))
    const docLang = escapeHtmlTitle(resolveDocumentLang(project))
    writeFileSync(
      join(buildRoot, 'index.html'),
      `<!doctype html>\n<html lang="${docLang}">\n<head>\n  <meta charset="utf-8" />\n  <meta name="viewport" content="width=device-width, initial-scale=1" />\n  <title>${docTitle}</title>\n</head>\n<body>\n  <div id="root"></div>\n  <script type="module" src="/main.tsx"></script>\n</body>\n</html>\n`,
      'utf8'
    )
    writeFileSync(
      join(buildRoot, 'main.tsx'),
      `import './app.css'\nimport { createRoot } from 'react-dom/client'\nimport { App } from './.generated/app.tsx'\nconst mountBase = new URL('..', import.meta.url).pathname.replace(/\\/+$/, '')\n;(globalThis as Record<string, unknown>).__PART_ROUTER_BASENAME__ = mountBase\nconst el = document.getElementById('root')\nif (el !== null) createRoot(el).render(<App />)\n`,
      'utf8'
    )

    mkdirSync(outDir, { recursive: true })
    /** Programmatic Vite bundler. */
    const vite = loadViteModule(projectDir)
    await vite.build({
      root: buildRoot,
      base: options.basePath ?? './',
      mode: 'production',
      logLevel: 'silent',
      plugins: [createWorkspaceResolvePlugin(projectDir)],
      oxc: { jsx: { runtime: 'automatic', development: false } },
      define: { 'process.env.NODE_ENV': '"production"' },
      resolve: {
        alias: buildProdViteAliases(projectDir),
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
