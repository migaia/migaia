/**
 * Plugin & project discovery helpers for the static scanner (`framework/scan-plugins.ts`). Reads
 * `part.config.ts`, resolves workspace or relative plugin directories, scans plugin parts, and
 * discovers `<org>/<name>` projects without sorting growable directory listings.
 */
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs'
import { basename, dirname, join, resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import type { IConfig, IProjectConfig } from './define.ts'
import { createHostError, HostErrorCode } from './error-code.ts'
import { toRepoRelativePath } from './loc.ts'
import { registerPlugin, type IMutablePluginRegistry, type IPartPlugin } from './plugin-registry.ts'
import { scanFragmentsDir, scanPluginUnits } from './scan-extras.ts'
import { unitKey, type IDiscoveredProject, type IFragmentUnit, type IUnit } from './scan-types.ts'
import { readModule } from './static-read.ts'
import { hostErrorText, PROJECT_CONFIG_FILE } from './text.ts'

/** Valid unit id pattern: lowercase kebab-case (`a-z`, `0-9`, `-`). */
const VALID_UNIT_ID_RE = /^[a-z0-9][a-z0-9-]*$/

/** True when `id` is a valid lowercase kebab-case unit identifier. */
export function isValidUnitId(id: string): boolean {
  return VALID_UNIT_ID_RE.test(id)
}

/** `defineXXX` factory name of each unit kind (the default export must call it). */
export const DEFINE_OF: Readonly<Record<string, string>> = {
  store: 'defineStore',
  derive: 'defineDerive',
  resource: 'defineResource',
  effect: 'defineEffect',
  errors: 'defineErrors',
  context: 'defineContext',
  model: 'defineModel',
  hook: 'defineHook',
  helper: 'defineHelper',
  messages: 'defineMessages',
  layout: 'defineLayout',
  theme: 'defineTheme',
  style: 'defineStyle',
  rules: 'defineRules',
  flow: 'defineFlow',
  part: 'definePart'
}

/** Defaults added by the `defineXXX` factories (kept in sync with `define.ts`). */
export const DEFAULTS: Readonly<Record<string, Record<string, unknown>>> = {
  effect: { reads: [], writes: [], resources: [] },
  part: { events: [] }
}

/** Module file of a unit entry: a `.ts`/`.tsx` file or a folder with `index.ts(x)`. */
export function moduleFile(
  folder: string,
  entry: string
): { readonly id: string; readonly file: string } | undefined {
  /** Absolute entry path inside the kind folder. */
  const full = join(folder, entry)
  /** True for a part folder or a TypeScript module; other files (notes, assets) are not units. */
  const isDir = statSync(full).isDirectory()
  if (
    (isDir || /\.tsx?$/.test(entry)) &&
    !entry.endsWith('.d.ts') &&
    !/^[a-z0-9][a-z0-9-]*(\.tsx?)?$/.test(entry)
  ) {
    throw createHostError(HostErrorCode.INVALID_UNIT_ID, hostErrorText.invalidUnitId(full))
  }
  if (isDir) {
    for (const index of ['index.tsx', 'index.ts']) {
      if (existsSync(join(full, index))) return { id: entry, file: join(full, index) }
    }
    return undefined
  }
  /** Filename match for kebab-case unit module files. */
  const match = /^([a-z0-9][a-z0-9-]*)\.tsx?$/.exec(entry)
  return match ? { id: match[1], file: full } : undefined
}

/** Appends a unit into an index bucket map keyed by `localId`. */
export function pushPartBucket(map: Map<string, IUnit[]>, localId: string, unit: IUnit): void {
  /** Existing unit list for `localId`, if any. */
  const list = map.get(localId)
  if (list) list.push(unit)
  else map.set(localId, [unit])
}

/**
 * Locates the nearest directory containing `subdir` walking upward from `startDir` (bounded to 6
 * levels).
 */
function findWorkspaceDir(startDir: string, subdir: string): string | undefined {
  /** Current directory cursor. */
  let cur = resolve(startDir)
  for (let depth = 0; depth < 6; depth += 1) {
    /** Candidate folder at this ancestor level. */
    const candidate = join(cur, subdir)
    if (existsSync(candidate) && statSync(candidate).isDirectory()) return candidate
    /** Parent directory of `cur`. */
    const parent = dirname(cur)
    if (parent === cur) break
    cur = parent
  }
  return undefined
}

/** Workspace sub-plugin aliases mapping logical plugin names to monorepo package paths. */
const WORKSPACE_PLUGIN_ALIASES: Readonly<Record<string, readonly string[]>> = {
  layout: ['part-layouts', 'part-plugin-layout'],
  motion: ['part-plugin-dom'],
  shell: ['part-plugin-react/src/shell'],
  'context-react': ['part-plugin-react/src/context-react'],
  'hooks-react': ['part-plugin-react/src/hooks-react'],
  'chart-echarts': ['part-plugin-chart/src/echarts'],
  'chart-lightweight': ['part-plugin-chart/src/lightweight'],
  'chart-recharts': ['part-plugin-chart/src/recharts'],
  'chart-vega': ['part-plugin-chart/src/vega']
}

/**
 * Resolves a named plugin inside a monorepo `packages/` root (`part-plugin-<name>`, `part-layouts`,
 * or subpath plugin manifests inside multi-plugin workspace packages).
 */
function resolveWorkspacePackagePlugin(packagesDir: string, entry: string): string | undefined {
  /** Candidate directory paths relative to `packagesDir` for a workspace plugin entry. */
  const candidates = WORKSPACE_PLUGIN_ALIASES[entry] ?? [
    `part-plugin-${entry}`,
    `part-${entry}`,
    entry
  ]
  for (const name of candidates) {
    /** Candidate absolute package directory. */
    const full = join(packagesDir, name)
    if (existsSync(full) && statSync(full).isDirectory()) return full
  }
  return undefined
}

/** Reads optional `part.config.ts` from a project root statically without executing module code. */
export function readProjectConfig(root: string): IProjectConfig {
  /** Path to optional project configuration module. */
  const configPath = join(root, PROJECT_CONFIG_FILE)
  if (!existsSync(configPath)) return {}
  /** Statically parsed AST facts for `part.config.ts`. */
  const facts = readModule(configPath)
  /**
   * Extracted plain config object from either `defineProjectConfig({...})` or `export default
   * {...}`.
   */
  const raw =
    facts.define?.callee === 'defineProjectConfig' ? facts.define.config : facts.defaultLiteral
  if (raw === undefined) {
    throw createHostError(
      HostErrorCode.INVALID_PROJECT_CONFIG,
      hostErrorText.invalidProjectConfig(configPath)
    )
  }
  return raw as IProjectConfig
}

/**
 * Resolves a plugin entry (`'shadcn'`, `'layout'`, or `'../../plugins/shadcn'`) to its absolute
 * directory path.
 */
export function resolvePluginDir(projectRoot: string, entry: string): string {
  if (entry.startsWith('.') || entry.startsWith('/')) {
    /** Relative or absolute path resolved from `projectRoot`. */
    const direct = resolve(projectRoot, entry)
    if (existsSync(direct) && statSync(direct).isDirectory()) return direct
  }
  /** Workspace-level `plugins/` directory containing named plugins. */
  const pluginsDir = findWorkspaceDir(projectRoot, 'plugins')
  if (pluginsDir !== undefined) {
    /** Candidate directory under `<workspace>/plugins/<entry>`. */
    const named = join(pluginsDir, entry)
    if (existsSync(named) && statSync(named).isDirectory()) return named
  }
  /** Monorepo `packages/` directory containing `@migaia/part-plugin-*` packages. */
  const packagesDir = findWorkspaceDir(projectRoot, 'packages')
  if (packagesDir !== undefined) {
    const pkgDir = resolveWorkspacePackagePlugin(packagesDir, entry)
    if (pkgDir !== undefined) return pkgDir
  }
  /** Fallback to sibling `packages/` next to `@migaia/part-host`. */
  const siblingPkgDir = resolveWorkspacePackagePlugin(
    resolve(import.meta.dirname, '..', '..'),
    entry
  )
  if (siblingPkgDir !== undefined) return siblingPkgDir
  throw createHostError(
    HostErrorCode.PLUGIN_NOT_FOUND,
    hostErrorText.pluginNotFound(entry, projectRoot)
  )
}

/**
 * Loads one plugin entry module. A dev host passes its own Vite server's `ssrLoadModule`, whose
 * module graph invalidates edited plugin files; everything else uses native `import`.
 */
export type IPluginModuleLoader = (entryPath: string) => Promise<Record<string, unknown>>

/** Native ESM loader for plugin entry modules (cached by the runtime for the process lifetime). */
export function loadPluginModuleNative(entryPath: string): Promise<Record<string, unknown>> {
  return import(pathToFileURL(entryPath).href) as Promise<Record<string, unknown>>
}

/**
 * Dynamically imports a plugin's `entry` module (`plugin.ts`) and merges its `IPartPlugin` into
 * `registry`.
 */
async function loadPluginEntry(
  entryPath: string,
  registry: IMutablePluginRegistry,
  loadModule: IPluginModuleLoader
): Promise<void> {
  /** Dynamically imported plugin entry module. */
  let mod: Record<string, unknown>
  try {
    mod = await loadModule(entryPath)
  } catch (error) {
    throw createHostError(
      HostErrorCode.PLUGIN_ENTRY_INVALID,
      hostErrorText.pluginEntryInvalid(entryPath),
      error
    )
  }
  /** Candidate `IPartPlugin` export (`export default` preferred, fallback `export const plugin`). */
  const candidate = (mod.default ?? mod.plugin) as IPartPlugin | undefined
  if (
    candidate === null ||
    typeof candidate !== 'object' ||
    typeof candidate.name !== 'string' ||
    candidate.name.length === 0
  ) {
    throw createHostError(
      HostErrorCode.PLUGIN_ENTRY_INVALID,
      hostErrorText.pluginEntryInvalid(entryPath)
    )
  }
  registerPlugin(registry, candidate)
}

/**
 * Scans a plugin directory's parts, hooks, fragments, sub-plugins, and optional `entry` extension
 * module.
 */
export async function scanPlugin(
  pluginDir: string,
  projectRoot: string,
  units: Map<string, IUnit>,
  unitFiles: Set<string>,
  pluginParts: Map<string, IUnit[]>,
  pluginRoots: string[],
  visitedDirs: Set<string>,
  registry: IMutablePluginRegistry,
  fragments: Map<string, IFragmentUnit>,
  loadModule: IPluginModuleLoader
): Promise<void> {
  /** Canonical absolute path of `pluginDir` used to prevent duplicate scans or cycles. */
  const absDir = resolve(pluginDir)
  if (visitedDirs.has(absDir)) return
  visitedDirs.add(absDir)
  pluginRoots.push(absDir)

  /** Optional `plugin.json` manifest inside the plugin root. */
  const manifestPath = join(absDir, 'plugin.json')
  /** Plugin namespace name (defaults to directory basename). */
  let pluginName = basename(absDir)
  /** Parts subdirectory inside the plugin (defaults to `'parts'`). */
  let partsDirName = 'parts'
  /** Hooks subdirectory inside the plugin (defaults to `'hooks'`). */
  let hooksDirName = 'hooks'
  /** Styles subdirectory inside the plugin (defaults to `'styles'`). */
  let stylesDirName = 'styles'
  /** Rules subdirectory inside the plugin (defaults to `'rules'`). */
  let rulesDirName = 'rules'
  /** Fragments subdirectory inside the plugin (defaults to `'fragments'`). */
  let fragmentsDirName = 'fragments'
  /** Optional relative path to the plugin extension entry module (`plugin.ts`). */
  let entryRel: string | undefined
  /** Optional dependent sub-plugins declared by this plugin manifest. */
  let subPlugins: readonly string[] = []
  if (existsSync(manifestPath)) {
    try {
      /** Parsed plugin manifest object. */
      const manifest = JSON.parse(readFileSync(manifestPath, 'utf8')) as {
        readonly name?: unknown
        readonly partsDir?: unknown
        readonly hooksDir?: unknown
        readonly stylesDir?: unknown
        readonly rulesDir?: unknown
        readonly fragmentsDir?: unknown
        readonly entry?: unknown
        readonly plugins?: unknown
      }
      if (typeof manifest.name === 'string' && manifest.name.length > 0) pluginName = manifest.name
      if (typeof manifest.partsDir === 'string' && manifest.partsDir.length > 0)
        partsDirName = manifest.partsDir
      if (typeof manifest.hooksDir === 'string' && manifest.hooksDir.length > 0)
        hooksDirName = manifest.hooksDir
      if (typeof manifest.stylesDir === 'string' && manifest.stylesDir.length > 0)
        stylesDirName = manifest.stylesDir
      if (typeof manifest.rulesDir === 'string' && manifest.rulesDir.length > 0)
        rulesDirName = manifest.rulesDir
      if (typeof manifest.fragmentsDir === 'string' && manifest.fragmentsDir.length > 0) {
        fragmentsDirName = manifest.fragmentsDir
      }
      if (typeof manifest.entry === 'string' && manifest.entry.length > 0) entryRel = manifest.entry
      if (Array.isArray(manifest.plugins)) {
        subPlugins = manifest.plugins.filter(
          (item): item is string => typeof item === 'string' && item.length > 0
        )
      }
    } catch (error) {
      throw createHostError(
        HostErrorCode.PLUGIN_MANIFEST_INVALID,
        hostErrorText.pluginManifestInvalid(manifestPath),
        error
      )
    }
  }

  for (const dep of subPlugins) {
    /** Resolved directory path of dependent sub-plugin. */
    const depDir = resolvePluginDir(projectRoot, dep)
    await scanPlugin(
      depDir,
      projectRoot,
      units,
      unitFiles,
      pluginParts,
      pluginRoots,
      visitedDirs,
      registry,
      fragments,
      loadModule
    )
  }

  if (entryRel !== undefined) {
    await loadPluginEntry(resolve(absDir, entryRel), registry, loadModule)
  }

  /** Where this plugin's units are collected. */
  const target = { pluginName, moduleFile, units, unitFiles, registry }
  scanPluginUnits(join(absDir, hooksDirName), hooksDirName, 'hook', 'defineHook', target)
  scanPluginUnits(join(absDir, stylesDirName), stylesDirName, 'style', 'defineStyle', target)
  scanPluginUnits(join(absDir, rulesDirName), rulesDirName, 'rules', 'defineRules', target)
  scanFragmentsDir(
    join(absDir, fragmentsDirName),
    'plugin',
    pluginName,
    `plugins/${pluginName}/${fragmentsDirName}`,
    fragments,
    registry
  )

  /** Absolute path to the plugin's parts directory. */
  const partsDir = join(absDir, partsDirName)
  if (!existsSync(partsDir)) return
  for (const entry of readdirSync(partsDir)) {
    /** Resolved module entry inside the plugin parts folder. */
    const found = moduleFile(partsDir, entry)
    if (found === undefined) continue
    /** Statically extracted AST facts of the plugin part module. */
    const facts = readModule(found.file)
    /** Evaluated `definePart` config. */
    const config = (
      facts.define?.callee === DEFINE_OF.part
        ? { kind: 'part', ...DEFAULTS.part, ...facts.define.config }
        : undefined
    ) as IConfig | undefined
    if (config?.kind !== 'part') {
      throw createHostError(
        HostErrorCode.INVALID_DEFAULT_EXPORT,
        hostErrorText.invalidDefaultExport(
          `plugins/${pluginName}/${partsDirName}/${entry}`,
          DEFINE_OF.part
        )
      )
    }
    /** Qualified canonical unit id `<pluginName>:<partId>`. */
    const unitId = found.id.includes(':') ? found.id : `${pluginName}:${found.id}`
    /** Unqualified local part id. */
    const localId = found.id.includes(':') ? found.id.slice(found.id.indexOf(':') + 1) : found.id
    const partUnitKey = unitKey('part', unitId)
    const existingPart = units.get(partUnitKey)
    if (
      existingPart !== undefined &&
      existingPart.source !== undefined &&
      existingPart.source !== pluginName
    ) {
      registry.conflicts.push({
        kind: 'part',
        id: unitId,
        existingPlugin: existingPart.source,
        conflictingPlugin: pluginName
      })
    }
    /** Constructed plugin part unit record. */
    const unit: IUnit = {
      kind: 'part',
      id: unitId,
      localId,
      source: pluginName,
      origin: 'plugin',
      file: found.file,
      path: toRepoRelativePath(found.file, projectRoot),
      config,
      exports: facts.exports,
      runtimeImports: facts.runtimeImports,
      ...(facts.defineLoc === undefined ? {} : { defineLoc: facts.defineLoc }),
      exportLocs: facts.exportLocs,
      configKeyLocs: facts.configKeyLocs,
      literals: facts.literals
    }
    units.set(partUnitKey, unit)
    unitFiles.add(resolve(found.file))
    pushPartBucket(pluginParts, localId, unit)
  }
}

/**
 * Discovers all projects under `<projectsRoot>/<org>/<name>/` (each containing
 * `part.project.json`). Maps `acme/orders-app` -> `<outDir>` and `platform/studio` ->
 * `<outDir>/studio`.
 */
export function discoverProjects(
  projectsRoot: string,
  outDir: string
): readonly IDiscoveredProject[] {
  if (!existsSync(projectsRoot)) return []
  /** Discovered projects in deterministic directory order. */
  const discovered: IDiscoveredProject[] = []
  for (const org of readdirSync(projectsRoot)) {
    /** Absolute path to `<projectsRoot>/<org>`. */
    const orgDir = join(projectsRoot, org)
    if (!statSync(orgDir).isDirectory()) continue
    for (const name of readdirSync(orgDir)) {
      /** Absolute path to `<projectsRoot>/<org>/<name>`. */
      const root = join(orgDir, name)
      if (!statSync(root).isDirectory()) continue
      /** Project manifest file path. */
      const manifestPath = join(root, 'part.project.json')
      if (!existsSync(manifestPath)) continue
      /** Parsed `part.project.json` metadata. */
      const manifest = JSON.parse(readFileSync(manifestPath, 'utf8')) as {
        readonly org?: string
        readonly project?: string
        readonly title?: string
        readonly studio?: boolean
        readonly library?: boolean
      }
      /** Canonical project id `<org>/<name>`. */
      const id = `${manifest.org ?? org}/${manifest.project ?? name}`
      /** True for the platform Studio project. */
      const isStudio = id === 'platform/studio' || manifest.studio === true
      /** True for reusable library projects (no standalone SPA codegen target). */
      const isLibrary = manifest.library === true
      /** Codegen output directory for this project (`acme/product-admin` is the default main app). */
      const projectOutDir = isStudio
        ? join(outDir, 'studio')
        : id === 'acme/product-admin'
          ? outDir
          : join(outDir, org, name)
      discovered.push({
        id,
        org: manifest.org ?? org,
        project: manifest.project ?? name,
        title: manifest.title ?? id,
        root,
        outDir: projectOutDir,
        isStudio,
        ...(isLibrary ? { isLibrary: true } : {}),
        previewUrl: isStudio ? '/studio/' : '/'
      })
    }
  }
  return discovered
}
