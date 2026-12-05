/**
 * Derive wiring emitter (`framework/react/emitters/derive.ts`): Emits `useDerive_*` hooks using
 * hoisted module-level selectors, field-level subscriptions (supporting built-in, external
 * `source`, and plugin `emit` stores), optional `cache` (`key`/`ttl`), async derives with
 * `AbortController`, and parameterized bindings.
 */
import { parseStoreRead, type IProject, type IUnit } from '@migaia/part-host'
import {
  ident,
  isExternalSourceStore,
  RUNTIME_CORE,
  RUNTIME_REACT,
  spec,
  storeEmitterOf,
  storeScopeOf,
  type Imports,
  type SelectorRegistry
} from '../layer-emitter.ts'

/** Emits a store slice read expression inside `wiring.ts`, honoring plugin `IStoreEmitter`s. */
function emitDeriveStoreSelect(
  project: IProject,
  storeId: string,
  storeExpr: string,
  selectorExpr: string,
  file: string,
  imports: Imports,
  reactRuntime: string
): string {
  /** Optional plugin store emitter registered for `storeId`. */
  const pluginEmitter = storeEmitterOf(project, storeId)
  if (pluginEmitter !== undefined) {
    return pluginEmitter.emitSelect({ file, imports, storeExpr, selectorExpr })
  }
  const selectHook = isExternalSourceStore(project, storeId) ? 'useExternalSelect' : 'useSelect'
  imports.add(reactRuntime, selectHook)
  return `${selectHook}(${storeExpr}, ${selectorExpr})`
}

/**
 * Emits derives with hoisted module-level selectors, caching, async abort, and params into
 * `wiring.ts`.
 */
export function emitWiringDerives(
  project: IProject,
  derives: readonly IUnit[],
  file: string,
  imports: Imports,
  selectors: SelectorRegistry,
  body: string[]
): void {
  if (derives.length === 0) return
  /** React runtime import specifier. */
  const reactRuntime = spec(file, RUNTIME_REACT)
  /** Core runtime import specifier. */
  const coreRuntime = spec(file, RUNTIME_CORE)
  /** True when at least one derive reads a whole store without a field selector. */
  let needIdentity = false
  /** Emitted `useDerive_*` function blocks and cache instances. */
  const deriveLines: string[] = []

  for (const u of derives) {
    if (u.config.kind !== 'derive') continue
    const did = ident(u.id)
    const computeAlias = `compute_${did}`
    imports.add(spec(file, u.file), `${u.config.compute} as ${computeAlias}`)

    const hookLines: string[] = []
    const deps: string[] = []
    const storeArgs = new Map<
      string,
      { whole?: string; fields: { readonly field: string; readonly varName: string }[] }
    >()
    const scopedVars = new Map<string, string>()

    for (const entry of u.config.reads) {
      const { store, field } = parseStoreRead(entry)
      const sid = ident(store)
      const scope = storeScopeOf(project, store)
      let storeExpr = `store_${sid}`
      if (scope === 'page' || scope === 'section') {
        let localVar = scopedVars.get(store)
        if (localVar === undefined) {
          localVar = `ctxStore_${sid}`
          scopedVars.set(store, localVar)
          hookLines.push(`  const ${localVar} = useStore_${sid}()`)
        }
        storeExpr = localVar
      }

      let bucket = storeArgs.get(store)
      if (bucket === undefined) {
        bucket = { fields: [] }
        storeArgs.set(store, bucket)
      }

      if (field === undefined) {
        needIdentity = true
        const varName = `read_${sid}`
        const selectExpr = emitDeriveStoreSelect(
          project,
          store,
          storeExpr,
          'selectIdentity',
          file,
          imports,
          reactRuntime
        )
        hookLines.push(`  const ${varName} = ${selectExpr}`)
        deps.push(varName)
        bucket.whole = varName
      } else {
        const selName = selectors.storeField(store, field, `IState_${sid}`)
        const varName = `read_${sid}_${ident(field)}`
        const selectExpr = emitDeriveStoreSelect(
          project,
          store,
          storeExpr,
          selName,
          file,
          imports,
          reactRuntime
        )
        hookLines.push(`  const ${varName} = ${selectExpr}`)
        deps.push(varName)
        bucket.fields.push({ field, varName })
      }
    }

    const argParts: string[] = []
    for (const [store, bucket] of storeArgs) {
      if (bucket.whole !== undefined) {
        argParts.push(`${JSON.stringify(store)}: ${bucket.whole}`)
      } else {
        const fieldParts = bucket.fields.map((f) => `${JSON.stringify(f.field)}: ${f.varName}`)
        argParts.push(`${JSON.stringify(store)}: { ${fieldParts.join(', ')} }`)
      }
    }
    const depsObjExpr = `{ ${argParts.join(', ')} }`
    const cacheCfg = u.config.cache
    const cacheVar = cacheCfg !== undefined ? `deriveCache_${did}` : undefined
    if (cacheVar !== undefined) {
      imports.add(coreRuntime, 'DeriveCache')
      deriveLines.push(`const ${cacheVar} = new DeriveCache()`)
    }

    if (u.config.incremental === true || u.config.schedule !== undefined) {
      imports.add(reactRuntime, 'useIncrementalDerive')
      const depList = [...deps, 'params']
      const scheduleArg =
        u.config.schedule !== undefined ? `, ${JSON.stringify(u.config.schedule)}` : ''
      const fnArg =
        u.config.incremental === true
          ? `${computeAlias} as any`
          : `(inp, _prev, _changed, sctx) => (${computeAlias} as any)(inp, params ?? sctx)`
      deriveLines.push(
        `export function useDerive_${did}(params?: Readonly<Record<string, unknown>>) {`,
        ...hookLines,
        `  return useIncrementalDerive(${depsObjExpr}, [${depList.join(', ')}], ${fnArg}${scheduleArg})`,
        '}'
      )
    } else if (u.config.async === true) {
      imports.add(reactRuntime, 'useAsyncDerive')
      const depList = [...deps, 'params']
      if (cacheVar !== undefined) {
        imports.add(coreRuntime, 'buildDeriveCacheKey')
        const keyPrefix = cacheCfg?.key === undefined ? 'undefined' : JSON.stringify(cacheCfg.key)
        const ttlArg = cacheCfg?.ttl === undefined ? 'undefined' : String(cacheCfg.ttl)
        deriveLines.push(
          `export function useDerive_${did}(params?: Readonly<Record<string, unknown>>) {`,
          ...hookLines,
          `  const depsObj = ${depsObjExpr}`,
          `  const cacheKey = buildDeriveCacheKey(${keyPrefix}, depsObj, params)`,
          `  return useAsyncDerive((signal) => (${computeAlias} as any)(depsObj, { signal, params }), [${depList.join(', ')}], { store: ${cacheVar}, key: cacheKey, ttl: ${ttlArg} })`,
          '}'
        )
      } else {
        deriveLines.push(
          `export function useDerive_${did}(params?: Readonly<Record<string, unknown>>) {`,
          ...hookLines,
          `  return useAsyncDerive((signal) => (${computeAlias} as any)(${depsObjExpr}, { signal, params }), [${depList.join(', ')}])`,
          '}'
        )
      }
    } else if (cacheVar !== undefined) {
      imports.add('react', 'useMemo')
      imports.add(coreRuntime, 'evalCachedDerive')
      const keyPrefix = cacheCfg?.key === undefined ? 'undefined' : JSON.stringify(cacheCfg.key)
      const ttlArg = cacheCfg?.ttl === undefined ? 'undefined' : String(cacheCfg.ttl)
      const depList = [...deps, 'params']
      deriveLines.push(
        `export function useDerive_${did}(params?: Readonly<Record<string, unknown>>) {`,
        ...hookLines,
        `  return useMemo(() => evalCachedDerive(${cacheVar}, ${keyPrefix}, ${ttlArg}, ${depsObjExpr}, params, ${computeAlias} as any), [${depList.join(', ')}])`,
        '}'
      )
    } else {
      imports.add('react', 'useMemo')
      imports.add(coreRuntime, 'SharedDeriveResult')
      const depList = [...deps, 'params']
      /** Module-level result every param-less reader of this derive shares. */
      const sharedVar = `sharedDerive_${did}`
      deriveLines.push(`const ${sharedVar} = new SharedDeriveResult()`)
      deriveLines.push(
        `export function useDerive_${did}(params?: Readonly<Record<string, unknown>>) {`,
        ...hookLines,
        `  return useMemo(() => (params === undefined ? ${sharedVar}.read([${deps.join(', ')}], ${depsObjExpr}, ${computeAlias} as any) : (${computeAlias} as any)(${depsObjExpr}, params)), [${depList.join(', ')}])`,
        '}'
      )
    }
  }

  body.push('', '// derives: hoisted module-level selectors with field-level subscriptions')
  if (needIdentity) body.push('const selectIdentity = <T,>(state: T): T => state')
  for (const decl of selectors.declarations()) body.push(decl)
  body.push(...deriveLines)
}
