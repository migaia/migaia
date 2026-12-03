/**
 * Declarative client bootstrap emitter (`@migaia/part-plugin-react`): validates
 * `project.config.boot` through `@migaia/part-host`'s canonical `resolveProjectBootConfigOrThrow`
 * resolver and synthesizes strongly typed `boot.ts` modules using generated `wiring.ts` handles
 * with zero `as never` casts and zero app-specific names.
 */
import {
  resolveProjectBootConfigOrThrow,
  type IProject,
  type IResolvedBootExportRef,
  type IResolvedBootHook,
  type IResolvedBootMirror,
  type IResolvedBootStoreRef
} from '@migaia/part-host'
import {
  fileHeader,
  ident,
  Imports,
  isExternalSourceStore,
  resourceEmitterOf,
  RUNTIME_CORE,
  RUNTIME_REACT,
  spec,
  storeEmitterOf
} from '../layer-emitter.ts'

/** Shared mutable emission state threaded across `boot.ts` helper builders. */
type IBootEmitState = {
  readonly project: IProject
  readonly bootFile: string
  readonly wiringSpec: string
  readonly imports: Imports
  readonly adapters: string[]
  readonly storeExprs: Map<string, string>
  readonly readerExprs: Map<string, string>
  readonly unitExportAliases: Map<string, string>
  unitExportCounter: number
}

/** Emits or reuses a typed app-scoped store expression usable in `boot.ts` mirrors and hooks. */
function resolveBootStoreExpr(state: IBootEmitState, canonicalStoreId: string): string {
  /** Previously resolved expression for this store. */
  const existing = state.storeExprs.get(canonicalStoreId)
  if (existing !== undefined) return existing
  /** Identifier-safe suffix for `store_<sid>`. */
  const sid = ident(canonicalStoreId)
  state.imports.add(state.wiringSpec, `store_${sid}`)
  /** Pluggable store emitter when `config.emit` is configured. */
  const pluginEmitter = storeEmitterOf(state.project, canonicalStoreId)
  /** Emitted typed store handle expression. */
  let expr: string
  if (pluginEmitter !== undefined) {
    /** Adapter variable exposing `IBootStoreHandle<IState_<sid>>` for plugin store engines. */
    const adapterVar = `bootStore_${sid}`
    const effectHandleExpr = pluginEmitter.emitEffectHandle({
      file: state.bootFile,
      imports: state.imports,
      storeExpr: `store_${sid}`
    })
    const subscribeExpr =
      pluginEmitter.emitSubscribe !== undefined
        ? pluginEmitter.emitSubscribe({
            file: state.bootFile,
            imports: state.imports,
            storeExpr: `store_${sid}`,
            listenerExpr: 'fn'
          })
        : `store_${sid}.subscribe(fn)`
    state.imports.add(spec(state.bootFile, RUNTIME_REACT), 'createBootStoreHandle')
    state.adapters.push(
      `const ${adapterVar} = createBootStoreHandle(${effectHandleExpr}, (fn: () => void) => ${subscribeExpr})`
    )
    expr = adapterVar
  } else if (isExternalSourceStore(state.project, canonicalStoreId)) {
    /** Adapter variable exposing `IBootStoreHandle<IState_<sid>>` for external source stores. */
    const adapterVar = `bootStore_${sid}`
    state.imports.add(spec(state.bootFile, RUNTIME_CORE), 'createExternalStoreHandle')
    state.imports.add(spec(state.bootFile, RUNTIME_REACT), 'createBootStoreHandle')
    state.adapters.push(
      `const ${adapterVar} = createBootStoreHandle(createExternalStoreHandle(store_${sid}), (fn: () => void) => store_${sid}.subscribe(fn))`
    )
    expr = adapterVar
  } else {
    expr = `store_${sid}`
  }
  state.storeExprs.set(canonicalStoreId, expr)
  return expr
}

/** Emits or reuses a typed `ResourceRead` handle expression for validated `<resourceId>.<op>`. */
function resolveBootReaderExpr(state: IBootEmitState, resourceId: string, op: string): string {
  /** Cache key for `<resourceId>.<op>`. */
  const key = `${resourceId}.${op}`
  /** Previously resolved reader expression. */
  const existing = state.readerExprs.get(key)
  if (existing !== undefined) return existing
  /** Identifier-safe resource suffix. */
  const rid = ident(resourceId)
  /** Identifier-safe operation suffix. */
  const oid = ident(op)
  /** Emitted reader handle expression. */
  let expr: string
  if (resourceEmitterOf(state.project, resourceId) === undefined) {
    const readVar = `read_${rid}_${oid}`
    state.imports.add(state.wiringSpec, readVar)
    expr = readVar
  } else {
    const adapterVar = `bootRead_${rid}_${oid}`
    state.imports.add(state.wiringSpec, `resource_${rid}`)
    state.imports.add(spec(state.bootFile, RUNTIME_CORE), 'ResourceRead')
    state.adapters.push(
      `const ${adapterVar} = new ResourceRead(${JSON.stringify(key)}, () => resource_${rid}.${op}())`
    )
    expr = adapterVar
  }
  state.readerExprs.set(key, expr)
  return expr
}

/** Emits or reuses a named import alias for a validated `boot.hooks[].exports` entry. */
function resolveBootUnitExportExpr(
  state: IBootEmitState,
  exportRef: IResolvedBootExportRef
): string {
  /** Dedup key combining unit file path and export identifier. */
  const cacheKey = `${exportRef.unit.file}#${exportRef.ref.export}`
  /** Previously assigned local import alias, if any. */
  const existing = state.unitExportAliases.get(cacheKey)
  if (existing !== undefined) return existing
  /** Unique local alias imported into `boot.ts`. */
  const alias = `bootExport_${state.unitExportCounter}_${ident(exportRef.ref.export)}`
  state.unitExportCounter += 1
  state.imports.add(
    spec(state.bootFile, exportRef.unit.file),
    `${exportRef.ref.export} as ${alias}`
  )
  state.unitExportAliases.set(cacheKey, alias)
  return alias
}

/** Emits one strongly typed `mirrorResourceRead(...)` statement for a validated boot mirror. */
function emitBootMirrorLine(state: IBootEmitState, mirror: IResolvedBootMirror): string {
  /** Resolved typed app-scoped store handle expression. */
  const storeExpr = resolveBootStoreExpr(state, mirror.canonicalStoreId)
  /** Resolved typed `ResourceRead` handle expression. */
  const readerExpr = resolveBootReaderExpr(state, mirror.resourceId, mirror.readOp)
  /** Serialized mirror options literal fields. */
  const optFields: string[] = [`field: ${JSON.stringify(mirror.spec.field)}`]
  if (mirror.spec.statusField !== undefined) {
    optFields.push(`statusField: ${JSON.stringify(mirror.spec.statusField)}`)
  }
  if (mirror.spec.skipOnErrorResult === true) {
    optFields.push('skipOnErrorResult: true')
  }
  state.imports.add(spec(state.bootFile, RUNTIME_REACT), 'mirrorResourceRead')
  return `  mirrorResourceRead(${storeExpr}, ${readerExpr}, { ${optFields.join(', ')} })`
}

/** Formats typed store map entries (`"id": storeExpr`) for a resolved boot hook. */
function emitBootHookStores(
  state: IBootEmitState,
  stores: readonly IResolvedBootStoreRef[]
): string {
  /** Emitted property entries under `ctx.stores`. */
  const entries: string[] = []
  for (const ref of stores) {
    const storeExpr = resolveBootStoreExpr(state, ref.canonicalStoreId)
    entries.push(`${JSON.stringify(ref.storeId)}: ${storeExpr}`)
  }
  return `stores: { ${entries.join(', ')} }`
}

/** Emits one strongly typed startup hook invocation statement for a validated boot hook. */
function emitBootHookLine(state: IBootEmitState, hook: IResolvedBootHook): string {
  /** Local import alias for the helper's boot entrypoint. */
  const hookAlias = `bootHook_${hook.index}_${ident(hook.spec.run)}`
  state.imports.add(spec(state.bootFile, hook.helperUnit.file), `${hook.spec.run} as ${hookAlias}`)

  /** Context object properties passed into the boot hook without type-erasing casts. */
  const ctxEntries: string[] = []
  if (hook.i18n) {
    state.imports.add(state.wiringSpec, 'i18n')
    ctxEntries.push('i18n')
  }
  if (hook.stores.length > 0) {
    ctxEntries.push(emitBootHookStores(state, hook.stores))
  }
  if (hook.readers.length > 0) {
    /** Per-resource reader maps injected under `ctx.readers`. */
    const resourceEntries: string[] = []
    for (const readerRef of hook.readers) {
      const opEntries: string[] = []
      for (const op of readerRef.readOps) {
        const readerExpr = resolveBootReaderExpr(state, readerRef.resourceId, op)
        opEntries.push(`${JSON.stringify(op)}: ${readerExpr}`)
      }
      resourceEntries.push(`${JSON.stringify(readerRef.resourceId)}: { ${opEntries.join(', ')} }`)
    }
    ctxEntries.push(`readers: { ${resourceEntries.join(', ')} }`)
  }
  if (hook.exports.length > 0) {
    /** Unit export entries injected under `ctx.exports`. */
    const exportEntries: string[] = []
    for (const exportRef of hook.exports) {
      const expr = resolveBootUnitExportExpr(state, exportRef)
      exportEntries.push(`${JSON.stringify(exportRef.aliasKey)}: ${expr}`)
    }
    ctxEntries.push(`exports: { ${exportEntries.join(', ')} }`)
  }
  if (hook.spec.options !== undefined) {
    ctxEntries.push(`options: ${JSON.stringify(hook.spec.options)}`)
  }
  return `  ${hookAlias}({ ${ctxEntries.join(', ')} })`
}

/**
 * Emits `boot.ts` when `project.config.boot` declares at least one mirror or startup hook. Returns
 * `undefined` for projects without declarative boot configuration.
 */
export function emitBoot(
  project: IProject,
  bootFile: string,
  wiringFile: string
): string | undefined {
  /** Optional declarative boot specification from `part.config.ts`. */
  const boot = project.config.boot
  if (boot === undefined) return undefined
  if ((boot.mirrors?.length ?? 0) === 0 && (boot.hooks?.length ?? 0) === 0) return undefined

  /** Validated mirrors and startup hooks resolved by `@migaia/part-host`. */
  const resolved = resolveProjectBootConfigOrThrow(project)

  /** Mutable emission accumulator for this `boot.ts` file. */
  const state: IBootEmitState = {
    project,
    bootFile,
    wiringSpec: spec(bootFile, wiringFile),
    imports: new Imports(),
    adapters: [],
    storeExprs: new Map(),
    readerExprs: new Map(),
    unitExportAliases: new Map(),
    unitExportCounter: 0
  }

  /** Ordered body statements executed inside `bootApp()`. */
  const statements: string[] = []
  for (const mirror of resolved.mirrors) {
    statements.push(emitBootMirrorLine(state, mirror))
  }
  for (const hook of resolved.hooks) {
    statements.push(emitBootHookLine(state, hook))
  }

  /** Rendered import block at the top of `boot.ts`. */
  const importBlock = state.imports.print()
  /** Optional module-level adapter declarations for plugin/external stores or readers. */
  const adapterBlock = state.adapters.length > 0 ? `${state.adapters.join('\n')}\n\n` : ''
  /** Module body containing the idempotent `bootApp()` function. */
  const body = [
    '/** Ensures declared client mirrors and startup hooks run at most once per runtime. */',
    'let booted = false',
    '',
    '/** Boots declared project client mirrors and startup hooks from generated wiring. */',
    'export function bootApp(): void {',
    '  if (booted) return',
    '  booted = true',
    ...statements,
    '}',
    ''
  ].join('\n')
  return `${fileHeader(project)}${importBlock ? `${importBlock}\n\n` : '\n'}${adapterBlock}${body}`
}
