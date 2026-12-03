/**
 * Canonical declarative `part.config.ts` `boot` validator & resolver (`@migaia/part-host`): single
 * source of truth shared by `checkMetadataDiscipline` and codegen emitters (such as
 * `@migaia/part-plugin-react` `emitBoot`). Every validation diagnostic names the exact boot entry
 * and the specific failure reason.
 */
import type {
  IProjectBootHookSpec,
  IProjectBootMirrorSpec,
  IProjectBootUnitExportRef
} from './define.ts'
import { createHostError, HostErrorCode } from './error-code.ts'
import { resolveStoreId, unitKey, type IProject, type IUnit } from './scan.ts'
import { hostErrorText } from './text.ts'

/** Validated and resolved `boot.mirrors[]` entry ready for code emission. */
export type IResolvedBootMirror = {
  /** Zero-based index inside `project.config.boot.mirrors`. */
  readonly index: number
  /** Original declared mirror specification. */
  readonly spec: IProjectBootMirrorSpec
  /** Resource unit id parsed from `<resourceId>.<readOp>`. */
  readonly resourceId: string
  /** Declared read operation name parsed from `<resourceId>.<readOp>`. */
  readonly readOp: string
  /** Resolved scanned resource unit. */
  readonly resourceUnit: IUnit
  /** Original store id referenced by `spec.store`. */
  readonly storeId: string
  /** Canonical scanned store unit id (resolving unqualified library/plugin aliases). */
  readonly canonicalStoreId: string
  /** Resolved app-scoped scanned store unit. */
  readonly storeUnit: IUnit
}

/** Validated and resolved app-scoped store reference inside `boot.hooks[].stores`. */
export type IResolvedBootStoreRef = {
  /** Original store key declared in `hook.stores` (used as the property name under `ctx.stores`). */
  readonly storeId: string
  /** Canonical scanned store unit id. */
  readonly canonicalStoreId: string
  /** Resolved app-scoped scanned store unit. */
  readonly unit: IUnit
}

/** Validated and resolved resource reader reference inside `boot.hooks[].readers`. */
export type IResolvedBootReaderRef = {
  /** Resource unit id declared in `hook.readers`. */
  readonly resourceId: string
  /** Resolved scanned resource unit. */
  readonly unit: IUnit
  /** Declared read operation names in declaration order. */
  readonly readOps: readonly string[]
}

/** Validated and resolved unit export reference inside `boot.hooks[].exports`. */
export type IResolvedBootExportRef = {
  /** Key exposed under `ctx.exports.<aliasKey>`. */
  readonly aliasKey: string
  /** Original unit/export reference from `part.config.ts`. */
  readonly ref: IProjectBootUnitExportRef
  /** Resolved scanned unit exporting `ref.export`. */
  readonly unit: IUnit
}

/** Validated and resolved `boot.hooks[]` entry ready for code emission. */
export type IResolvedBootHook = {
  /** Zero-based index inside `project.config.boot.hooks`. */
  readonly index: number
  /** Original declared startup hook specification. */
  readonly spec: IProjectBootHookSpec
  /** Resolved scanned helper unit exporting `spec.run`. */
  readonly helperUnit: IUnit
  /** True when the generated `i18n` runtime handle should be injected. */
  readonly i18n: boolean
  /** Validated app-scoped store references injected under `ctx.stores`. */
  readonly stores: readonly IResolvedBootStoreRef[]
  /** Validated resource reader references injected under `ctx.readers`. */
  readonly readers: readonly IResolvedBootReaderRef[]
  /** Validated unit export references injected under `ctx.exports`. */
  readonly exports: readonly IResolvedBootExportRef[]
}

/** One structured validation diagnostic produced while resolving `project.config.boot`. */
export type IBootResolveError = {
  /** Registered `part.host` error code. */
  readonly code: HostErrorCode
  /** Specific boot entry label (e.g. `boot.mirrors[0]` or `boot.hooks[1] ("init.start")`). */
  readonly entry: string
  /** Diagnostic message naming both the boot entry and the exact reason. */
  readonly message: string
  /** Project-relative config path (`part.config.ts`). */
  readonly path: string
}

/** Complete resolution result for `project.config.boot`. */
export type IResolvedProjectBoot = {
  /** True when the project declares at least one `messages` unit (`wiring.ts` exports `i18n`). */
  readonly hasMessages: boolean
  /** Validated mirror entries ready for emission. */
  readonly mirrors: readonly IResolvedBootMirror[]
  /** Validated startup hook entries ready for emission. */
  readonly hooks: readonly IResolvedBootHook[]
  /** Every validation error collected across mirrors and startup hooks. */
  readonly errors: readonly IBootResolveError[]
}

/** Indexed resource read metadata collected once per `resolveProjectBootConfig` call. */
type IIndexedBootResources = {
  readonly hasMessages: boolean
  readonly resources: ReadonlyMap<
    string,
    {
      readonly unit: IUnit
      readonly readOps: readonly string[]
      readonly readOpSet: ReadonlySet<string>
    }
  >
}

/** Indexes project `messages` presence and `resource` read operations in a single O(units) pass. */
function indexBootResources(project: IProject): IIndexedBootResources {
  /** True when any scanned unit is a `messages` catalog. */
  let hasMessages = false
  /** Resource metadata keyed by `unit.id`. */
  const resources = new Map<
    string,
    {
      readonly unit: IUnit
      readonly readOps: readonly string[]
      readonly readOpSet: ReadonlySet<string>
    }
  >()
  for (const unit of project.units.values()) {
    if (unit.config.kind === 'messages') {
      hasMessages = true
    } else if (unit.config.kind === 'resource') {
      const readOps = unit.config.reads ?? []
      resources.set(unit.id, { unit, readOps, readOpSet: new Set(readOps) })
    }
  }
  return { hasMessages, resources }
}

/** Validates one app-scoped store reference for a boot mirror or startup hook. */
function resolveBootStore(
  project: IProject,
  storeId: string,
  entry: string,
  errors: IBootResolveError[]
): IResolvedBootStoreRef | undefined {
  /** Store lookup outcome across project, library, and plugin units. */
  const storeRes = resolveStoreId(project, storeId)
  if (storeRes.status === 'ambiguous') {
    errors.push({
      code: HostErrorCode.AMBIGUOUS_UNIT_ID,
      entry,
      path: 'part.config.ts',
      message: hostErrorText.bootEntryDiagnostic(
        entry,
        hostErrorText.ambiguousUnitId('store', storeId, storeRes.candidates)
      )
    })
    return undefined
  }
  if (storeRes.status !== 'found' || storeRes.unit.config.kind !== 'store') {
    errors.push({
      code: HostErrorCode.UNIT_NOT_FOUND,
      entry,
      path: 'part.config.ts',
      message: hostErrorText.bootEntryDiagnostic(
        entry,
        hostErrorText.unitNotFound('store', storeId)
      )
    })
    return undefined
  }
  /** Declared lifetime scope of the store (defaults to `'app'`). */
  const scope = storeRes.unit.config.scope ?? 'app'
  if (scope !== 'app') {
    errors.push({
      code: HostErrorCode.INVALID_PROJECT_CONFIG,
      entry,
      path: 'part.config.ts',
      message: hostErrorText.invalidBootEntry(
        entry,
        `store "${storeId}" has scope "${scope}"; boot entries require an app-scoped store`
      )
    })
    return undefined
  }
  return {
    storeId,
    canonicalStoreId: storeRes.unit.id,
    unit: storeRes.unit
  }
}

/** Resolves and validates one `boot.mirrors[index]` entry. */
function resolveBootMirror(
  project: IProject,
  indexed: IIndexedBootResources,
  mirror: IProjectBootMirrorSpec,
  index: number,
  errors: IBootResolveError[]
): IResolvedBootMirror | undefined {
  /** Human-readable entry label identifying this mirror in diagnostics. */
  const entry = `boot.mirrors[${index}]`
  /** Separator between `<resourceId>` and `<readOp>`. */
  const dot = mirror.resource.indexOf('.')
  /** Resolved resource unit, when valid. */
  let resourceUnit: IUnit | undefined
  /** Parsed resource unit id. */
  let resourceId = ''
  /** Parsed read operation name. */
  let readOp = ''
  if (dot <= 0 || dot === mirror.resource.length - 1) {
    errors.push({
      code: HostErrorCode.INVALID_PROJECT_CONFIG,
      entry,
      path: 'part.config.ts',
      message: hostErrorText.invalidBootEntry(
        entry,
        `resource "${mirror.resource}" must use "<resourceId>.<readOp>" format`
      )
    })
  } else {
    resourceId = mirror.resource.slice(0, dot)
    readOp = mirror.resource.slice(dot + 1)
    const resEntry = indexed.resources.get(resourceId)
    if (resEntry === undefined) {
      errors.push({
        code: HostErrorCode.UNIT_NOT_FOUND,
        entry,
        path: 'part.config.ts',
        message: hostErrorText.bootEntryDiagnostic(
          entry,
          hostErrorText.unitNotFound('resource', resourceId)
        )
      })
    } else if (!resEntry.readOpSet.has(readOp)) {
      errors.push({
        code: HostErrorCode.MATERIAL_MISSING,
        entry,
        path: 'part.config.ts',
        message: hostErrorText.bootEntryDiagnostic(
          entry,
          hostErrorText.materialMissing(resEntry.unit.path, 'read operation', readOp)
        )
      })
    } else {
      resourceUnit = resEntry.unit
    }
  }
  /** Resolved app-scoped target store, when valid. */
  const resolvedStore = resolveBootStore(project, mirror.store, entry, errors)
  if (resourceUnit === undefined || resolvedStore === undefined) return undefined
  return {
    index,
    spec: mirror,
    resourceId,
    readOp,
    resourceUnit,
    storeId: resolvedStore.storeId,
    canonicalStoreId: resolvedStore.canonicalStoreId,
    storeUnit: resolvedStore.unit
  }
}

/** Resolves and validates one `boot.hooks[index]` entry. */
function resolveBootHook(
  project: IProject,
  indexed: IIndexedBootResources,
  hook: IProjectBootHookSpec,
  index: number,
  errors: IBootResolveError[]
): IResolvedBootHook | undefined {
  /** Human-readable entry label identifying this startup hook in diagnostics. */
  const entry = `boot.hooks[${index}] ("${hook.helper}.${hook.run}")`
  /** Scanned helper unit owning `hook.run`. */
  const helperUnit = project.units.get(unitKey('helper', hook.helper))
  /** Error count prior to validating this hook. */
  const errorStart = errors.length
  if (helperUnit === undefined || helperUnit.config.kind !== 'helper') {
    errors.push({
      code: HostErrorCode.UNIT_NOT_FOUND,
      entry,
      path: 'part.config.ts',
      message: hostErrorText.bootEntryDiagnostic(
        entry,
        hostErrorText.unitNotFound('helper', hook.helper)
      )
    })
  } else if (!helperUnit.exports.has(hook.run)) {
    errors.push({
      code: HostErrorCode.MATERIAL_MISSING,
      entry,
      path: 'part.config.ts',
      message: hostErrorText.bootEntryDiagnostic(
        entry,
        hostErrorText.materialMissing(helperUnit.path, 'boot hook export', hook.run)
      )
    })
  }

  if (hook.i18n === true && !indexed.hasMessages) {
    errors.push({
      code: HostErrorCode.UNIT_NOT_FOUND,
      entry,
      path: 'part.config.ts',
      message: hostErrorText.bootEntryDiagnostic(
        entry,
        hostErrorText.unitNotFound('messages', 'default')
      )
    })
  }

  /** Validated store references for `ctx.stores`. */
  const stores: IResolvedBootStoreRef[] = []
  for (const storeId of hook.stores ?? []) {
    const resolved = resolveBootStore(project, storeId, entry, errors)
    if (resolved !== undefined) stores.push(resolved)
  }

  /** Validated resource reader references for `ctx.readers`. */
  const readers: IResolvedBootReaderRef[] = []
  for (const resId of hook.readers ?? []) {
    const resEntry = indexed.resources.get(resId)
    if (resEntry === undefined) {
      errors.push({
        code: HostErrorCode.UNIT_NOT_FOUND,
        entry,
        path: 'part.config.ts',
        message: hostErrorText.bootEntryDiagnostic(
          entry,
          hostErrorText.unitNotFound('resource', resId)
        )
      })
    } else {
      readers.push({ resourceId: resId, unit: resEntry.unit, readOps: resEntry.readOps })
    }
  }

  /** Validated unit export references for `ctx.exports`. */
  const exportsList: IResolvedBootExportRef[] = []
  for (const [aliasKey, ref] of Object.entries(hook.exports ?? {})) {
    const refEntry = `${entry} exports.${aliasKey}`
    const refUnit = project.units.get(ref.unit)
    if (refUnit === undefined) {
      errors.push({
        code: HostErrorCode.UNIT_NOT_FOUND,
        entry: refEntry,
        path: 'part.config.ts',
        message: hostErrorText.bootEntryDiagnostic(
          refEntry,
          hostErrorText.unitNotFound('unit', ref.unit)
        )
      })
    } else if (!refUnit.exports.has(ref.export)) {
      errors.push({
        code: HostErrorCode.MATERIAL_MISSING,
        entry: refEntry,
        path: 'part.config.ts',
        message: hostErrorText.bootEntryDiagnostic(
          refEntry,
          hostErrorText.materialMissing(refUnit.path, 'export', ref.export)
        )
      })
    } else {
      exportsList.push({ aliasKey, ref, unit: refUnit })
    }
  }

  if (helperUnit === undefined || errors.length > errorStart) return undefined
  return {
    index,
    spec: hook,
    helperUnit,
    i18n: hook.i18n === true,
    stores,
    readers,
    exports: exportsList
  }
}

/**
 * Validates and resolves every `boot.mirrors` and `boot.hooks` entry declared in `part.config.ts`
 * against scanned project units in O(units + bootEntries). Collects every validation error without
 * throwing so contract checks report all problems at once.
 */
export function resolveProjectBootConfig(project: IProject): IResolvedProjectBoot {
  /** Indexed message presence and resource read operations. */
  const indexed = indexBootResources(project)
  /** Optional declarative boot configuration on `part.config.ts`. */
  const boot = project.config.boot
  if (boot === undefined) {
    return { hasMessages: indexed.hasMessages, mirrors: [], hooks: [], errors: [] }
  }
  /** Accumulated structured diagnostics. */
  const errors: IBootResolveError[] = []
  /** Validated mirror entries. */
  const mirrors: IResolvedBootMirror[] = []
  /** Declared mirror specs. */
  const rawMirrors = boot.mirrors ?? []
  for (let i = 0; i < rawMirrors.length; i += 1) {
    const resolved = resolveBootMirror(project, indexed, rawMirrors[i], i, errors)
    if (resolved !== undefined) mirrors.push(resolved)
  }
  /** Validated startup hook entries. */
  const hooks: IResolvedBootHook[] = []
  /** Declared startup hook specs. */
  const rawHooks = boot.hooks ?? []
  for (let i = 0; i < rawHooks.length; i += 1) {
    const resolved = resolveBootHook(project, indexed, rawHooks[i], i, errors)
    if (resolved !== undefined) hooks.push(resolved)
  }
  return { hasMessages: indexed.hasMessages, mirrors, hooks, errors }
}

/**
 * Resolves `project.config.boot` for code emission, throwing a coded `part.host` error naming the
 * exact boot entry and reason when any entry is invalid.
 */
export function resolveProjectBootConfigOrThrow(project: IProject): IResolvedProjectBoot {
  /** Full validation and resolution outcome. */
  const resolved = resolveProjectBootConfig(project)
  if (resolved.errors.length > 0) {
    const first = resolved.errors[0]
    throw createHostError(first.code, first.message)
  }
  return resolved
}
