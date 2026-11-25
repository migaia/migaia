/**
 * `context-react` codegen plugin (`plugins/context-react/plugin.ts`): Registers `contextEmitters: {
 * 'react-context': reactContextEmitter }` emitting native `React.createContext` Providers and
 * `useContext` consumers for third-party React interop.
 */
import type {
  IContextEmitter,
  IContextProvideEmitArgs,
  IContextReadEmitArgs,
  IContextWiringCtx,
  IPartPlugin
} from '@migaia/part-host'
import { bindingExpr } from '../emitters/bindings.ts'
import { ident, spec } from '../layer-emitter.ts'

/** Bare package specifier for the `context-react` runtime module. */
const RUNTIME_PATH = '@migaia/part-plugin-react/context-react'

/** Builds an indexed TypeScript type expression for a store field (`IState_<sid>['a']['b']`). */
function stateFieldTypeExpr(storeId: string, selectPath: string): string {
  /** Non-empty dot-separated path segments. */
  const segments = selectPath.split('.').filter(Boolean)
  /** Running indexed-access type expression. */
  let expr = `IState_${ident(storeId)}`
  for (const seg of segments) {
    expr += /^\d+$/.test(seg) ? '[number]' : `[${JSON.stringify(seg)}]`
  }
  return expr
}

/** Emits pure-TS `createReactContext` descriptors into `wiring.ts` (zero JSX). */
function emitReactContextWiring(ctx: IContextWiringCtx): void {
  /** Relative specifier pointing to `plugins/context-react/runtime.ts`. */
  const runtimeSpec = spec(ctx.file, RUNTIME_PATH)
  ctx.imports.add(runtimeSpec, 'createReactContext')

  /** Field type declarations for `IContext_<cid>`. */
  const fieldTypes: string[] = []
  for (const [field, src] of Object.entries(ctx.config.fields)) {
    fieldTypes.push(
      `readonly ${JSON.stringify(field)}: ${stateFieldTypeExpr(src.store, src.select)}`
    )
  }

  ctx.body.push(
    `export type IContext_${ctx.cid} = { ${fieldTypes.join('; ')} }`,
    `export const context_${ctx.cid} = createReactContext<IContext_${ctx.cid}>(${JSON.stringify(ctx.unit.id)})`,
    `export const Context_${ctx.cid} = context_${ctx.cid}.Context`
  )
}

/** Emits store subscriptions and memoized context payload on the providing node. */
function emitReactContextProvide(args: IContextProvideEmitArgs): void {
  const { ctx, state, config, cid } = args
  ctx.imports.add(spec(ctx.file, ctx.wiringFile), `context_${cid}`)
  ctx.imports.add('react', 'useMemo')

  /** Key-value property assignments inside the memoized Provider value object. */
  const entries: string[] = []
  /** Dependency list for `useMemo`. */
  const deps: string[] = []
  for (const [field, src] of Object.entries(config.fields)) {
    /** Local reactive variable reading the backing store field. */
    const varName = `ctx_${cid}_${ident(field)}`
    /** Emitted reactive store binding expression. */
    const expr = bindingExpr(ctx, state, { store: src.store, select: src.select })
    state.lines.push(`  const ${varName} = ${expr}`)
    entries.push(`${JSON.stringify(field)}: ${varName}`)
    deps.push(varName)
  }

  state.lines.push(
    `  const ctxValue_${cid} = useMemo(() => ({ ${entries.join(', ')} }), [${deps.join(', ')}])`
  )
}

/** Wraps the providing node JSX in native `<context_<cid>.Context.Provider>`. */
function wrapReactContextProvide(args: IContextProvideEmitArgs, element: string): string {
  return `<context_${args.cid}.Context.Provider value={ctxValue_${args.cid}}>${element}</context_${args.cid}.Context.Provider>`
}

/** Emits a `useContext`-backed field read expression on a consumer node. */
function emitReactContextRead(args: IContextReadEmitArgs): string {
  const { ctx, cid, field } = args
  ctx.imports.add(spec(ctx.file, ctx.wiringFile), `context_${cid}`)
  ctx.imports.add(spec(ctx.file, RUNTIME_PATH), 'useReactContextField')
  return `useReactContextField(context_${cid}, ${JSON.stringify(field)})`
}

/** Pluggable context emitter targeting native React Context (`emit: 'react-context'`). */
export const reactContextEmitter: IContextEmitter = {
  name: 'react-context',
  emitWiring: emitReactContextWiring,
  emitProvide: emitReactContextProvide,
  wrapProvide: wrapReactContextProvide,
  emitRead: emitReactContextRead
}

/** Default-exported plugin descriptor loaded via `plugins/context-react/plugin.json`. */
const contextReactPlugin: IPartPlugin = {
  name: 'context-react',
  contextEmitters: {
    'react-context': reactContextEmitter
  }
}

export default contextReactPlugin
