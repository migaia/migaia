/**
 * Static project scanner (`@migaia/part-host` equivalent in the POC). Scans `project/<org>/<name>/`
 * and its registered plugins (`part.config.ts`) without importing any material module. Uses
 * deterministic insertion order with zero sorting on growable lists.
 */
import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { join, relative, resolve } from 'node:path'
import type { IConfig } from './define.ts'
import { createHostError, HostErrorCode } from './error-code.ts'
import { indexJsonFilePointers, toRepoRelativePath } from './loc.ts'
import { createPluginRegistry } from './plugin-registry.ts'
import { readProjectAliases } from './project-aliases.ts'
import {
  DEFAULTS,
  DEFINE_OF,
  discoverProjects,
  loadPluginModuleNative,
  moduleFile,
  pushPartBucket,
  readProjectConfig,
  resolvePluginDir,
  scanPlugin,
  type IPluginModuleLoader
} from './scan-plugins.ts'
import { resolveHookUnit, scanFragmentsDir } from './scan-extras.ts'
import {
  readLibraryLock,
  resolveProjectLibraries,
  scanLibrary,
  type ILibraryLockEntry,
  type ILibraryLockFile,
  type IResolvedLibrary
} from './scan-libs.ts'
import {
  KIND_FOLDERS,
  unitKey,
  type IFragmentUnit,
  type IPage,
  type IProject,
  type IUnit,
  type IUnitOrigin
} from './scan-types.ts'
import { readModule } from './static-read.ts'
import { hostErrorText } from './text.ts'

export {
  discoverProjects,
  readLibraryLock,
  resolveHookUnit,
  type ILibraryLockEntry,
  type ILibraryLockFile,
  type IResolvedLibrary
}
export {
  chainOf,
  columnsOf,
  isAssetRef,
  isBinding,
  isErrorRef,
  isI18nRef,
  isItemRef,
  isResultRef,
  KIND_FOLDERS,
  parseStoreRead,
  resolvePartId,
  resolveStoreId,
  sectionStoresOf,
  unitKey,
  type IBehaviorDismiss,
  type IBehaviorRole,
  type IAgentDeclaration,
  type IBehaviorSpec,
  type IBinding,
  type IBoundarySpec,
  type ICatchClause,
  type ICondition,
  type IDiscoveredProject,
  type IEventChain,
  type IFragmentDefinition,
  type IFragmentSlotSpec,
  type IFragmentUnit,
  type IListTemplate,
  type IModifier,
  type INodeFormSpec,
  type INodeHook,
  type INodeResponsiveLayoutSpec,
  type INodeResponsiveSpec,
  type INodeStateSpec,
  NodeStateName,
  type IPage,
  type IPageNode,
  type IPartResolution,
  type IPartResolutionIndex,
  type IPartSlotOverride,
  type IProject,
  type IRoutePrefetchMode,
  type IRouteScrollMode,
  type IStep,
  type IStepControlFlow,
  type IStepInto,
  type IUnit,
  type IUnitOrigin,
  type IVirtualListConfig
} from './scan-types.ts'

/** Options for `scanProject`. */
export type IScanProjectOptions = {
  /** Loader for plugin entry modules (defaults to native `import`). */
  readonly loadPluginModule?: IPluginModuleLoader
}

/**
 * Loads a project and its declared plugins statically (configs are plain literals). Never imports
 * material modules and never sorts growable collections. Plugin entry modules load through
 * `options.loadPluginModule`, so a dev host can use its own Vite server.
 */
export async function scanProject(
  root: string,
  _bust = '',
  options: IScanProjectOptions = {}
): Promise<IProject> {
  /** Absolute path to the project manifest. */
  const manifestPath = join(root, 'part.project.json')
  /** Parsed project manifest info. */
  const info = existsSync(manifestPath)
    ? (JSON.parse(readFileSync(manifestPath, 'utf8')) as IProject['info'])
    : { org: 'local', project: 'app' }
  /** Optional `part.config.ts` settings. */
  const config = readProjectConfig(root)
  /** Path aliases from the project `tsconfig.json`, read once for this scan. */
  const aliases = readProjectAliases(root)
  /** All scanned units keyed by `<kind>:<id>`. */
  const units = new Map<string, IUnit>()
  /** Absolute file paths of all registered units for O(1) hidden-import checks. */
  const unitFiles = new Set<string>()
  /** Store initial state top-level field names for editor bindings. */
  const storeShapes = new Map<string, readonly string[]>()
  /** Tier 1 unqualified project-local parts. */
  const projectParts = new Map<string, IUnit>()
  /** Tier 2 unqualified library-namespaced parts. */
  const libraryParts = new Map<string, IUnit[]>()
  /** Pre-indexed library stores keyed by unqualified `localId` for O(1) lookup. */
  const libraryStores = new Map<string, IUnit[]>()
  /** Tier 3 unqualified plugin parts. */
  const pluginParts = new Map<string, IUnit[]>()
  /** Resolved plugin root directories. */
  const pluginRoots: string[] = []
  /** Tracks already scanned plugin directories for O(1) deduplication. */
  const visitedPlugins = new Set<string>()
  /** Merged plugin extension registry populated dynamically from plugin entries. */
  const pluginRegistry = createPluginRegistry()
  /** Declarative fragments scanned from project `fragments/` and registered plugins' `fragmentsDir`. */
  const fragments = new Map<string, IFragmentUnit>()

  for (const [folder, kind] of Object.entries(KIND_FOLDERS)) {
    /** Kind folder path inside the project root. */
    const dir = join(root, folder)
    if (!existsSync(dir)) continue
    for (const entry of readdirSync(dir)) {
      /** Unit entry file resolution. */
      const found = moduleFile(dir, entry)
      if (found === undefined) continue
      /** Statically parsed module facts. */
      const facts = readModule(found.file)
      /** Evaluated unit config with factory defaults applied. */
      const unitConfig = (
        facts.define?.callee === DEFINE_OF[kind]
          ? { kind, ...DEFAULTS[kind], ...facts.define.config }
          : undefined
      ) as IConfig | undefined
      if (unitConfig?.kind !== kind) {
        throw createHostError(
          HostErrorCode.INVALID_DEFAULT_EXPORT,
          hostErrorText.invalidDefaultExport(relative(root, found.file), DEFINE_OF[kind])
        )
      }
      /** Library namespace declared on a part, if any. */
      const library = unitConfig.kind === 'part' ? unitConfig.library : undefined
      /** Canonical unit id (prefixed when a part declares `library`). */
      const unitId = library && !found.id.includes(':') ? `${library}:${found.id}` : found.id
      /** Unqualified local id. */
      const localId = found.id.includes(':') ? found.id.slice(found.id.indexOf(':') + 1) : found.id
      /** Origin tier of this unit: every file inside the project's own folders is a project unit. */
      const origin: IUnitOrigin = 'project'
      /** Constructed project unit record. */
      const unit: IUnit = {
        kind,
        id: unitId,
        localId,
        ...(library ? { source: library } : {}),
        origin,
        file: found.file,
        path: relative(root, found.file),
        repoPath: toRepoRelativePath(found.file, root),
        config: unitConfig,
        exports: facts.exports,
        runtimeImports: facts.runtimeImports,
        ...(facts.defineLoc === undefined ? {} : { defineLoc: facts.defineLoc }),
        exportLocs: facts.exportLocs,
        configKeyLocs: facts.configKeyLocs,
        treeLocs: facts.treeLocs,
        literals: facts.literals
      }
      units.set(unitKey(kind, unitId), unit)
      unitFiles.add(resolve(found.file))
      if (kind === 'part') {
        if (library) pushPartBucket(libraryParts, localId, unit)
        else projectParts.set(localId, unit)
      }
      if (unitConfig.kind === 'store' && unitConfig.initial !== undefined) {
        /** Statically evaluated initial object literal for this store. */
        const initial = facts.literals.get(unitConfig.initial)
        storeShapes.set(unitId, initial && typeof initial === 'object' ? Object.keys(initial) : [])
      }
    }
  }

  scanFragmentsDir(join(root, 'fragments'), 'project', undefined, 'fragments', fragments)

  for (const lib of resolveProjectLibraries(root, config)) {
    scanLibrary(
      lib,
      moduleFile,
      units,
      unitFiles,
      libraryParts,
      fragments,
      storeShapes,
      libraryStores
    )
  }

  for (const pluginEntry of config.plugins ?? []) {
    /** Resolved directory path of the plugin. */
    const pluginDir = resolvePluginDir(root, pluginEntry)
    await scanPlugin(
      pluginDir,
      root,
      units,
      unitFiles,
      pluginParts,
      pluginRoots,
      visitedPlugins,
      pluginRegistry,
      fragments,
      options.loadPluginModule ?? loadPluginModuleNative
    )
  }

  /** Page definitions scanned from `pages/*.json`. */
  const pages: IPage[] = []
  /** Pages folder path inside the project root. */
  const pagesDir = join(root, 'pages')
  if (existsSync(pagesDir)) {
    for (const entry of readdirSync(pagesDir)) {
      if (!entry.endsWith('.json')) continue
      /** Absolute page JSON file path. */
      const pageFile = join(pagesDir, entry)
      /** Parsed page JSON definition. */
      const page = JSON.parse(readFileSync(pageFile, 'utf8')) as Omit<IPage, 'path'>
      pages.push({
        ...page,
        path: `pages/${entry}`,
        repoPath: toRepoRelativePath(pageFile, root),
        pointerLocs: indexJsonFilePointers(pageFile)
      })
    }
  }

  return {
    root,
    info,
    config,
    units,
    unitFiles,
    pluginRoots,
    pluginRegistry,
    partIndex: { project: projectParts, libraries: libraryParts, plugins: pluginParts },
    libraryStores,
    fragments,
    pages,
    storeShapes,
    aliases
  }
}
