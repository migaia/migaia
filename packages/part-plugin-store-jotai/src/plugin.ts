/**
 * `store-jotai` codegen plugin (`plugins/store-jotai/plugin.ts`): Registers `storeEmitters: {
 * jotai: jotaiStoreEmitter }` so stores declaring `defineStore({ emit: 'jotai', ... })` emit native
 * `jotai/vanilla` atom/store calls (`createJotaiPartStore`, `useJotaiPartStore`, `setJotaiField`,
 * `dispatchJotaiStore`, `toJotaiEffectHandle`) with ZERO built-in `Store` wrapper.
 */
import type { IPartPlugin, IStoreEmitter, IStoreWiringCtx } from '@migaia/part-host'
import { spec } from '@migaia/part-host/emit'

/** Core runtime package imported by generated store wiring. */
const RUNTIME_CORE = '@migaia/part-runtime'
import { createJotaiStoreError, StoreJotaiErrorCode } from './runtime.ts'

/** Absolute path to the real Jotai store runtime module. */
const RUNTIME_PATH = '@migaia/part-plugin-store-jotai/runtime'

/** Builds the optional second options literal (`reducer`, `actions`) for `createJotaiPartStore`. */
function buildJotaiOptionsArg(ctx: IStoreWiringCtx, storeFileSpec: string): string {
  /** Named option entries emitted into the second argument object. */
  const entries: string[] = []
  if (ctx.config.reducer !== undefined) {
    ctx.imports.add(storeFileSpec, `${ctx.config.reducer} as reducer_${ctx.sid}`)
    entries.push(`reducer: reducer_${ctx.sid}`)
  }
  if (ctx.config.actions !== undefined) {
    entries.push(`actions: ${JSON.stringify(ctx.config.actions)}`)
  }
  return entries.length > 0 ? `, { ${entries.join(', ')} }` : ''
}

/**
 * Emits native `createJotaiPartStore` declarations (all 4 scopes + optional reducer/actions) into
 * `wiring.ts`.
 */
function emitJotaiWiring(ctx: IStoreWiringCtx): void {
  if (ctx.config.initial === undefined) {
    throw createJotaiStoreError(
      StoreJotaiErrorCode.INITIAL_MISSING,
      `store "${ctx.unit.id}" with emit: "jotai" must declare an initial export`
    )
  }
  /** Relative import specifier pointing to `plugins/store-jotai/runtime.ts`. */
  const runtimeSpec = spec(ctx.file, RUNTIME_PATH)
  /** Relative import specifier pointing to the user's store definition module. */
  const storeFileSpec = spec(ctx.file, ctx.unit.file)
  /** Resolved lifetime scope (defaults to `'app'`). */
  const scope = ctx.config.scope ?? 'app'
  /** Optional reducer/actions options snippet. */
  const optionsArg = buildJotaiOptionsArg(ctx, storeFileSpec)

  ctx.imports.add(runtimeSpec, 'createJotaiPartStore')
  ctx.imports.add(storeFileSpec, `${ctx.config.initial} as initial_${ctx.sid}`)
  ctx.body.push(`export type IState_${ctx.sid} = typeof initial_${ctx.sid}`)

  if (scope === 'app') {
    ctx.body.push(
      `export const store_${ctx.sid} = createJotaiPartStore(initial_${ctx.sid}${optionsArg})`
    )
    return
  }

  ctx.imports.add(runtimeSpec, 'type IJotaiPartStore')
  if (scope === 'part') {
    ctx.body.push(
      `export function createStore_${ctx.sid}(): IJotaiPartStore<IState_${ctx.sid}> {`,
      `  return createJotaiPartStore(initial_${ctx.sid}${optionsArg})`,
      '}'
    )
    return
  }

  /** Core runtime import specifier for coded `STORE_SCOPE_MISSING` errors. */
  const coreSpec = spec(ctx.file, RUNTIME_CORE)
  ctx.imports.add('react', 'createContext')
  ctx.imports.add('react', 'useContext')
  ctx.imports.add(coreSpec, 'CoreErrorCode')
  ctx.imports.add(coreSpec, 'coreErrorText')
  ctx.imports.add(coreSpec, 'createCoreError')
  ctx.body.push(
    `export function createStore_${ctx.sid}(): IJotaiPartStore<IState_${ctx.sid}> {`,
    `  return createJotaiPartStore(initial_${ctx.sid}${optionsArg})`,
    '}',
    `export const StoreContext_${ctx.sid} = createContext<IJotaiPartStore<IState_${ctx.sid}> | undefined>(undefined)`,
    `export function useStore_${ctx.sid}(): IJotaiPartStore<IState_${ctx.sid}> {`,
    `  const instance = useContext(StoreContext_${ctx.sid})`,
    `  if (instance === undefined) throw createCoreError(CoreErrorCode.STORE_SCOPE_MISSING, coreErrorText.storeScopeMissing('${ctx.unit.id}', '${scope}'))`,
    '  return instance',
    '}'
  )
}

/**
 * Store emitter generating native Jotai atom/store wiring, selector hooks, mutations, and effect
 * handles.
 */
export const jotaiStoreEmitter: IStoreEmitter = {
  name: 'jotai',
  emitWiring: emitJotaiWiring,
  emitSelect({ file, imports, storeExpr, selectorExpr }): string {
    imports.add(spec(file, RUNTIME_PATH), 'useJotaiPartStore')
    return `useJotaiPartStore(${storeExpr}, ${selectorExpr})`
  },
  emitSetField({ file, imports, storeExpr, field, valueExpr }): string {
    imports.add(spec(file, RUNTIME_PATH), 'setJotaiField')
    return `setJotaiField(${storeExpr}, ${JSON.stringify(field)}, ${valueExpr})`
  },
  emitDispatch({ file, imports, storeExpr, actionType, payloadExpr }): string {
    imports.add(spec(file, RUNTIME_PATH), 'dispatchJotaiStore')
    if (payloadExpr === undefined) {
      return `dispatchJotaiStore(${storeExpr}, { type: ${JSON.stringify(actionType)} })`
    }
    return `dispatchJotaiStore(${storeExpr}, { type: ${JSON.stringify(actionType)}, payload: ${payloadExpr} })`
  },
  emitGetState({ storeExpr }): string {
    return `${storeExpr}.get()`
  },
  emitSubscribe({ storeExpr, listenerExpr }): string {
    return `${storeExpr}.subscribe(${listenerExpr})`
  },
  emitEffectHandle({ file, imports, storeExpr }): string {
    imports.add(spec(file, RUNTIME_PATH), 'toJotaiEffectHandle')
    return `toJotaiEffectHandle(${storeExpr})`
  }
}

/** Default-exported plugin descriptor loaded via `plugins/store-jotai/plugin.json`. */
const storeJotaiPlugin: IPartPlugin = {
  name: 'store-jotai',
  storeEmitters: {
    jotai: jotaiStoreEmitter
  }
}

export default storeJotaiPlugin
