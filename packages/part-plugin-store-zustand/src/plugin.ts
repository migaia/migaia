/**
 * `store-zustand` codegen plugin (`plugins/store-zustand/plugin.ts`): Registers `storeEmitters: {
 * zustand: zustandStoreEmitter }` so stores declaring `defineStore({ emit: 'zustand', ... })` emit
 * native `zustand/vanilla` + `zustand` calls (`createZustandPartStore`, `useZustandPartStore`,
 * `setZustandField`, `dispatchZustandStore`, `toZustandEffectHandle`) with ZERO built-in `Store`
 * wrapper.
 */
import type { IPartPlugin, IStoreEmitter, IStoreWiringCtx } from '@migaia/part-host'
import { spec } from '@migaia/part-host/emit'
const RUNTIME_CORE = '@migaia/part-runtime'
import { createZustandStoreError, StoreZustandErrorCode } from './runtime.ts'

/** Absolute path to the real Zustand store runtime module. */
const RUNTIME_PATH = '@migaia/part-plugin-store-zustand/runtime'

/** Builds the optional second options literal (`reducer`, `actions`) for `createZustandPartStore`. */
function buildZustandOptionsArg(ctx: IStoreWiringCtx, storeFileSpec: string): string {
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
 * Emits native `createZustandPartStore` declarations (all 4 scopes + optional reducer/actions) into
 * `wiring.ts`.
 */
function emitZustandWiring(ctx: IStoreWiringCtx): void {
  if (ctx.config.initial === undefined) {
    throw createZustandStoreError(
      StoreZustandErrorCode.INITIAL_MISSING,
      `store "${ctx.unit.id}" with emit: "zustand" must declare an initial export`
    )
  }
  /** Relative import specifier pointing to `plugins/store-zustand/runtime.ts`. */
  const runtimeSpec = spec(ctx.file, RUNTIME_PATH)
  /** Relative import specifier pointing to the user's store definition module. */
  const storeFileSpec = spec(ctx.file, ctx.unit.file)
  /** Resolved lifetime scope (defaults to `'app'`). */
  const scope = ctx.config.scope ?? 'app'
  /** Optional reducer/actions options snippet. */
  const optionsArg = buildZustandOptionsArg(ctx, storeFileSpec)

  ctx.imports.add(runtimeSpec, 'createZustandPartStore')
  ctx.imports.add(storeFileSpec, `${ctx.config.initial} as initial_${ctx.sid}`)
  ctx.body.push(`export type IState_${ctx.sid} = typeof initial_${ctx.sid}`)

  if (scope === 'app') {
    ctx.body.push(
      `export const store_${ctx.sid} = createZustandPartStore(initial_${ctx.sid}${optionsArg})`
    )
    return
  }

  ctx.imports.add(runtimeSpec, 'type IZustandPartStore')
  if (scope === 'part') {
    ctx.body.push(
      `export function createStore_${ctx.sid}(): IZustandPartStore<IState_${ctx.sid}> {`,
      `  return createZustandPartStore(initial_${ctx.sid}${optionsArg})`,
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
    `export function createStore_${ctx.sid}(): IZustandPartStore<IState_${ctx.sid}> {`,
    `  return createZustandPartStore(initial_${ctx.sid}${optionsArg})`,
    '}',
    `export const StoreContext_${ctx.sid} = createContext<IZustandPartStore<IState_${ctx.sid}> | undefined>(undefined)`,
    `export function useStore_${ctx.sid}(): IZustandPartStore<IState_${ctx.sid}> {`,
    `  const instance = useContext(StoreContext_${ctx.sid})`,
    `  if (instance === undefined) throw createCoreError(CoreErrorCode.STORE_SCOPE_MISSING, coreErrorText.storeScopeMissing('${ctx.unit.id}', '${scope}'))`,
    '  return instance',
    '}'
  )
}

/**
 * Store emitter generating native Zustand store wiring, selector hooks, mutations, and effect
 * handles.
 */
export const zustandStoreEmitter: IStoreEmitter = {
  name: 'zustand',
  emitWiring: emitZustandWiring,
  emitSelect({ file, imports, storeExpr, selectorExpr }): string {
    imports.add(spec(file, RUNTIME_PATH), 'useZustandPartStore')
    return `useZustandPartStore(${storeExpr}, ${selectorExpr})`
  },
  emitSetField({ file, imports, storeExpr, field, valueExpr }): string {
    imports.add(spec(file, RUNTIME_PATH), 'setZustandField')
    return `setZustandField(${storeExpr}, ${JSON.stringify(field)}, ${valueExpr})`
  },
  emitDispatch({ file, imports, storeExpr, actionType, payloadExpr }): string {
    imports.add(spec(file, RUNTIME_PATH), 'dispatchZustandStore')
    if (payloadExpr === undefined) {
      return `dispatchZustandStore(${storeExpr}, { type: ${JSON.stringify(actionType)} })`
    }
    return `dispatchZustandStore(${storeExpr}, { type: ${JSON.stringify(actionType)}, payload: ${payloadExpr} })`
  },
  emitGetState({ storeExpr }): string {
    return `${storeExpr}.getState()`
  },
  emitSubscribe({ storeExpr, listenerExpr }): string {
    return `${storeExpr}.subscribe(${listenerExpr})`
  },
  emitEffectHandle({ file, imports, storeExpr }): string {
    imports.add(spec(file, RUNTIME_PATH), 'toZustandEffectHandle')
    return `toZustandEffectHandle(${storeExpr})`
  }
}

/** Default-exported plugin descriptor loaded via `plugins/store-zustand/plugin.json`. */
const storeZustandPlugin: IPartPlugin = {
  name: 'store-zustand',
  storeEmitters: {
    zustand: zustandStoreEmitter
  }
}

export default storeZustandPlugin
