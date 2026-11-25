/**
 * Store wiring emitter (`framework/react/emitters/store.ts`): Emits all 4 built-in store scopes
 * (`app`, `page`, `section`, `part`), reducer/actions options (State R3), direct external `source`
 * stores, and pluggable `IStoreEmitter` plugins (`emit`).
 */
import type { IProject, IUnit } from '@migaia/part-host'
import { ident, RUNTIME_CORE, spec, storeEmitterOf, type Imports } from '../layer-emitter.ts'

/**
 * Builds the optional 2nd constructor argument for `new Store(initial, ...)` (persist, reducer,
 * actions).
 */
function buildStoreOptionsExpr(
  project: IProject,
  unit: IUnit,
  sid: string,
  file: string,
  imports: Imports
): string {
  if (unit.config.kind !== 'store') return ''
  const c = unit.config
  /** Optional persistence descriptor expression. */
  const persistExpr = c.persist
    ? `{ storage: '${c.persist.storage}', key: '${project.info.org}/${project.info.project}/${unit.id}', version: ${c.persist.version} }`
    : undefined
  if (c.reducer === undefined && c.actions === undefined) {
    return persistExpr ? `, ${persistExpr}` : ''
  }
  /** Named option entries assembled for `IStoreOptions`. */
  const entries: string[] = []
  if (persistExpr !== undefined) entries.push(`persist: ${persistExpr}`)
  if (c.reducer !== undefined) {
    imports.add(spec(file, unit.file), `${c.reducer} as reducer_${sid}`)
    entries.push(`reducer: reducer_${sid}`)
  }
  if (c.actions !== undefined) {
    entries.push(`actions: ${JSON.stringify(c.actions)}`)
  }
  return `, { ${entries.join(', ')} }`
}

/**
 * Emits store declarations (all 4 scopes, reducers, `source` stores, and plugin `emit` stores) into
 * `wiring.ts`.
 */
export function emitWiringStores(
  project: IProject,
  stores: readonly IUnit[],
  file: string,
  imports: Imports,
  body: string[]
): void {
  if (stores.length === 0) return
  /** Core runtime import specifier. */
  const coreRuntime = spec(file, RUNTIME_CORE)
  body.push('// stores')
  for (const u of stores) {
    if (u.config.kind !== 'store') continue
    /** Identifier-safe store suffix. */
    const sid = ident(u.id)
    /** Pluggable store emitter when `config.emit` is specified. */
    const pluginEmitter = storeEmitterOf(project, u.id)
    if (pluginEmitter !== undefined) {
      pluginEmitter.emitWiring({ project, unit: u, config: u.config, sid, file, imports, body })
      continue
    }
    if (u.config.source !== undefined) {
      imports.add(spec(file, u.file), `${u.config.source} as source_${sid}`)
      body.push(
        `export type IState_${sid} = ReturnType<typeof source_${sid}.getState>`,
        `export const store_${sid} = source_${sid}`
      )
      continue
    }
    imports.add(coreRuntime, 'Store')
    imports.add(spec(file, u.file), `${u.config.initial} as initial_${sid}`)
    /** Optional persistence / reducer / actions options literal. */
    const optsArg = buildStoreOptionsExpr(project, u, sid, file, imports)
    /** Resolved store lifetime scope. */
    const scope = u.config.scope ?? 'app'
    body.push(`export type IState_${sid} = typeof initial_${sid}`)
    if (scope === 'app') {
      body.push(`export const store_${sid} = new Store(initial_${sid}${optsArg})`)
    } else if (scope === 'part') {
      body.push(
        `export function createStore_${sid}(): Store<IState_${sid}> {`,
        `  return new Store(initial_${sid}${optsArg})`,
        '}'
      )
    } else {
      imports.add('react', 'createContext')
      imports.add('react', 'useContext')
      imports.add(coreRuntime, 'CoreErrorCode')
      imports.add(coreRuntime, 'coreErrorText')
      imports.add(coreRuntime, 'createCoreError')
      body.push(
        `export function createStore_${sid}(): Store<IState_${sid}> {`,
        `  return new Store(initial_${sid}${optsArg})`,
        '}',
        `export const StoreContext_${sid} = createContext<Store<IState_${sid}> | undefined>(undefined)`,
        `export function useStore_${sid}(): Store<IState_${sid}> {`,
        `  const instance = useContext(StoreContext_${sid})`,
        `  if (instance === undefined) throw createCoreError(CoreErrorCode.STORE_SCOPE_MISSING, coreErrorText.storeScopeMissing('${u.id}', '${scope}'))`,
        '  return instance',
        '}'
      )
    }
  }
}
