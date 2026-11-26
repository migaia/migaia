/**
 * Library project scanner & lock-file loader (`framework/scan-libs.ts`): Reads optional
 * `part.libs.lock.json` and `part.config.ts` `libraries` path mappings, then scans each declared
 * library's `parts/`, `fragments/`, and `hooks/` as Tier 2 (`origin: 'library'`) units
 * (`<alias>:<localId>`) so unqualified resolution obeys `project > library > plugin`.
 */
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs'
import { join, relative, resolve } from 'node:path'
import type { IConfig, IProjectConfig } from './define.ts'
import { createHostError, HostErrorCode } from './error-code.ts'
import { scanFragmentsDir, type IModuleFileFn } from './scan-extras.ts'
import { DEFAULTS, DEFINE_OF, pushPartBucket } from './scan-plugins.ts'
import { unitKey, type IFragmentUnit, type IUnit } from './scan-types.ts'
import { readModule } from './static-read.ts'
import { hostErrorText } from './text.ts'

/** One locked library entry stored inside `part.libs.lock.json`. */
export type ILibraryLockEntry = {
  readonly path: string
  readonly version?: string
  readonly integrity?: string
}

/** Project-root library lock file (`part.libs.lock.json`). */
export type ILibraryLockFile = {
  readonly version: 1
  readonly libraries: Readonly<Record<string, ILibraryLockEntry>>
}

/** Resolved library directory ready to be scanned into a project. */
export type IResolvedLibrary = {
  readonly alias: string
  readonly dir: string
  readonly version?: string
  readonly integrity?: string
}

/** Reads and validates optional `part.libs.lock.json` inside `projectRoot`. */
export function readLibraryLock(projectRoot: string): ILibraryLockFile | undefined {
  /** Absolute path to the optional library lock file. */
  const lockPath = join(projectRoot, 'part.libs.lock.json')
  if (!existsSync(lockPath)) return undefined
  /** Parsed raw JSON object from `part.libs.lock.json`. */
  let parsed: unknown
  try {
    parsed = JSON.parse(readFileSync(lockPath, 'utf8'))
  } catch (error) {
    throw createHostError(
      HostErrorCode.LIBRARY_LOCK_INVALID,
      hostErrorText.libraryLockInvalid(lockPath, 'malformed JSON'),
      error
    )
  }
  if (parsed === null || typeof parsed !== 'object' || Array.isArray(parsed)) {
    throw createHostError(
      HostErrorCode.LIBRARY_LOCK_INVALID,
      hostErrorText.libraryLockInvalid(lockPath, 'root must be a JSON object')
    )
  }
  /** Typed lock root candidate. */
  const raw = parsed as { readonly version?: unknown; readonly libraries?: unknown }
  if (raw.version !== 1) {
    throw createHostError(
      HostErrorCode.LIBRARY_LOCK_INVALID,
      hostErrorText.libraryLockInvalid(lockPath, 'expected version: 1')
    )
  }
  if (raw.libraries === null || typeof raw.libraries !== 'object' || Array.isArray(raw.libraries)) {
    throw createHostError(
      HostErrorCode.LIBRARY_LOCK_INVALID,
      hostErrorText.libraryLockInvalid(lockPath, 'expected libraries object')
    )
  }
  /** Validated library lock entries keyed by alias. */
  const libraries: Record<string, ILibraryLockEntry> = {}
  for (const [alias, entry] of Object.entries(raw.libraries as Record<string, unknown>)) {
    if (entry === null || typeof entry !== 'object' || Array.isArray(entry)) {
      throw createHostError(
        HostErrorCode.LIBRARY_LOCK_INVALID,
        hostErrorText.libraryLockInvalid(lockPath, `library "${alias}" must be an object`)
      )
    }
    const item = entry as {
      readonly path?: unknown
      readonly version?: unknown
      readonly integrity?: unknown
    }
    if (typeof item.path !== 'string' || item.path.length === 0) {
      throw createHostError(
        HostErrorCode.LIBRARY_LOCK_INVALID,
        hostErrorText.libraryLockInvalid(
          lockPath,
          `library "${alias}" requires a non-empty string path`
        )
      )
    }
    libraries[alias] = {
      path: item.path,
      ...(typeof item.version === 'string' ? { version: item.version } : {}),
      ...(typeof item.integrity === 'string' ? { integrity: item.integrity } : {})
    }
  }
  return { version: 1, libraries }
}

/**
 * Resolves all declared external libraries from `part.libs.lock.json` and `part.config.ts`
 * (`libraries: Record<string, string>`). Lock entries take path precedence when both declare an
 * alias.
 */
export function resolveProjectLibraries(
  projectRoot: string,
  config: IProjectConfig
): readonly IResolvedLibrary[] {
  /** Parsed lock file entries, if `part.libs.lock.json` is present. */
  const lock = readLibraryLock(projectRoot)
  /** Ordered map of alias -> resolved entry metadata. */
  const merged = new Map<string, ILibraryLockEntry>()
  if (config.libraries !== undefined && !Array.isArray(config.libraries)) {
    for (const [alias, relPath] of Object.entries(config.libraries)) {
      if (typeof relPath === 'string' && relPath.length > 0) {
        merged.set(alias, { path: relPath })
      }
    }
  }
  if (lock !== undefined) {
    for (const [alias, entry] of Object.entries(lock.libraries)) {
      merged.set(alias, entry)
    }
  }
  /** Validated list of resolved library directories. */
  const out: IResolvedLibrary[] = []
  for (const [alias, entry] of merged) {
    /** Absolute directory path resolved relative to the consuming project root. */
    const dir = resolve(projectRoot, entry.path)
    if (!existsSync(dir) || !statSync(dir).isDirectory()) {
      throw createHostError(
        HostErrorCode.LIBRARY_NOT_FOUND,
        hostErrorText.libraryNotFound(alias, dir)
      )
    }
    out.push({
      alias,
      dir,
      ...(entry.version === undefined ? {} : { version: entry.version }),
      ...(entry.integrity === undefined ? {} : { integrity: entry.integrity })
    })
  }
  return out
}

/** Scans a declared library's `hooks/` directory into `units` and `unitFiles`. */
function scanLibraryHooks(
  lib: IResolvedLibrary,
  moduleFile: IModuleFileFn,
  units: Map<string, IUnit>,
  unitFiles: Set<string>
): void {
  /** Absolute path to the library's `hooks/` folder. */
  const hooksDir = join(lib.dir, 'hooks')
  if (!existsSync(hooksDir)) return
  for (const entry of readdirSync(hooksDir)) {
    const found = moduleFile(hooksDir, entry)
    if (found === undefined) continue
    const facts = readModule(found.file)
    const config = (
      facts.define?.callee === DEFINE_OF.hook ? { kind: 'hook', ...facts.define.config } : undefined
    ) as IConfig | undefined
    if (config?.kind !== 'hook') {
      throw createHostError(
        HostErrorCode.INVALID_DEFAULT_EXPORT,
        hostErrorText.invalidDefaultExport(`libraries/${lib.alias}/hooks/${entry}`, DEFINE_OF.hook)
      )
    }
    /** Canonical qualified library hook id `<alias>:<localId>`. */
    const unitId = found.id.includes(':') ? found.id : `${lib.alias}:${found.id}`
    /** Unqualified local hook id. */
    const localId = found.id.includes(':') ? found.id.slice(found.id.indexOf(':') + 1) : found.id
    const unit: IUnit = {
      kind: 'hook',
      id: unitId,
      localId,
      source: lib.alias,
      ...(lib.version === undefined ? {} : { version: lib.version }),
      origin: 'library',
      file: found.file,
      path: `libraries/${lib.alias}/hooks/${relative(hooksDir, found.file)}`,
      config,
      exports: facts.exports,
      runtimeImports: facts.runtimeImports
    }
    units.set(unitKey('hook', unitId), unit)
    unitFiles.add(resolve(found.file))
  }
}

/**
 * Scans a declared library's `stores/` directory into `units`, `unitFiles`, `libraryStores`, and
 * `storeShapes`.
 */
function scanLibraryStores(
  lib: IResolvedLibrary,
  moduleFile: IModuleFileFn,
  units: Map<string, IUnit>,
  unitFiles: Set<string>,
  libraryStores?: Map<string, IUnit[]>,
  storeShapes?: Map<string, readonly string[]>
): void {
  /** Absolute path to the library's `stores/` folder. */
  const storesDir = join(lib.dir, 'stores')
  if (!existsSync(storesDir)) return
  for (const entry of readdirSync(storesDir)) {
    const found = moduleFile(storesDir, entry)
    if (found === undefined) continue
    const facts = readModule(found.file)
    const config = (
      facts.define?.callee === DEFINE_OF.store
        ? { kind: 'store', ...facts.define.config }
        : undefined
    ) as IConfig | undefined
    if (config?.kind !== 'store') {
      throw createHostError(
        HostErrorCode.INVALID_DEFAULT_EXPORT,
        hostErrorText.invalidDefaultExport(
          `libraries/${lib.alias}/stores/${entry}`,
          DEFINE_OF.store
        )
      )
    }
    /** Canonical qualified library store id `<alias>:<localId>`. */
    const unitId = found.id.includes(':') ? found.id : `${lib.alias}:${found.id}`
    /** Unqualified local store id. */
    const localId = found.id.includes(':') ? found.id.slice(found.id.indexOf(':') + 1) : found.id
    const unit: IUnit = {
      kind: 'store',
      id: unitId,
      localId,
      source: lib.alias,
      ...(lib.version === undefined ? {} : { version: lib.version }),
      origin: 'library',
      file: found.file,
      path: `libraries/${lib.alias}/stores/${relative(storesDir, found.file)}`,
      config,
      exports: facts.exports,
      runtimeImports: facts.runtimeImports
    }
    units.set(unitKey('store', unitId), unit)
    unitFiles.add(resolve(found.file))
    if (libraryStores !== undefined) pushPartBucket(libraryStores, localId, unit)
    if (storeShapes !== undefined && config.initial !== undefined) {
      /** Statically evaluated initial object literal for this library store. */
      const initial = facts.literals.get(config.initial)
      storeShapes.set(unitId, initial && typeof initial === 'object' ? Object.keys(initial) : [])
    }
  }
}

/**
 * Scans a resolved library project's `parts/`, `stores/`, `fragments/`, and `hooks/` into the
 * consuming project's unit map, fragment map, and Tier 2 `libraryParts`/`libraryStores` indexes.
 */
export function scanLibrary(
  lib: IResolvedLibrary,
  moduleFile: IModuleFileFn,
  units: Map<string, IUnit>,
  unitFiles: Set<string>,
  libraryParts: Map<string, IUnit[]>,
  fragments: Map<string, IFragmentUnit>,
  storeShapes?: Map<string, readonly string[]>,
  libraryStores?: Map<string, IUnit[]>
): void {
  scanLibraryHooks(lib, moduleFile, units, unitFiles)
  scanLibraryStores(lib, moduleFile, units, unitFiles, libraryStores, storeShapes)
  scanFragmentsDir(
    join(lib.dir, 'fragments'),
    'library',
    lib.alias,
    `libraries/${lib.alias}/fragments`,
    fragments
  )

  /** Absolute path to the library's `parts/` folder. */
  const partsDir = join(lib.dir, 'parts')
  if (!existsSync(partsDir)) return
  for (const entry of readdirSync(partsDir)) {
    const found = moduleFile(partsDir, entry)
    if (found === undefined) continue
    const facts = readModule(found.file)
    const config = (
      facts.define?.callee === DEFINE_OF.part
        ? { kind: 'part', ...DEFAULTS.part, ...facts.define.config }
        : undefined
    ) as IConfig | undefined
    if (config?.kind !== 'part') {
      throw createHostError(
        HostErrorCode.INVALID_DEFAULT_EXPORT,
        hostErrorText.invalidDefaultExport(`libraries/${lib.alias}/parts/${entry}`, DEFINE_OF.part)
      )
    }
    /** Canonical qualified library part id `<alias>:<localId>`. */
    const unitId = found.id.includes(':') ? found.id : `${lib.alias}:${found.id}`
    /** Unqualified local part id. */
    const localId = found.id.includes(':') ? found.id.slice(found.id.indexOf(':') + 1) : found.id
    const unit: IUnit = {
      kind: 'part',
      id: unitId,
      localId,
      source: lib.alias,
      ...(lib.version === undefined ? {} : { version: lib.version }),
      origin: 'library',
      file: found.file,
      path: `libraries/${lib.alias}/parts/${relative(partsDir, found.file)}`,
      config,
      exports: facts.exports,
      runtimeImports: facts.runtimeImports
    }
    units.set(unitKey('part', unitId), unit)
    unitFiles.add(resolve(found.file))
    pushPartBucket(libraryParts, localId, unit)
  }
}
