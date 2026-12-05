/**
 * Event-chain expression, condition, and store-mutation emitters
 * (`framework/react/emitters/events-values.ts`): Handles `$event`/`$item`/`$result`/`$error` value
 * resolution, live synchronous `when` condition evaluation inside handlers, and
 * built-in/external/plugin store `set` & `patch` statements.
 */
import {
  isBinding,
  isErrorRef,
  isItemRef,
  isResultRef,
  type ICondition,
  type IProject
} from '@migaia/part-host'
import {
  buildPropertyAccess,
  ensureStoreVar,
  ident,
  isEventRef,
  isExternalSourceStore,
  storeEmitterOf,
  storeScopeOf,
  type INodeEmitState,
  type IPageEmitCtx
} from '../layer-emitter.ts'
import { bindingExpr } from './bindings.ts'

/** Active `$result`, `$error`, and `AbortSignal` local variable names in scope inside step branches. */
export type IStepScopeVars = {
  readonly resultVar?: string
  readonly errorVar?: string
  readonly signalVar?: string
}

/** Shared context threaded through recursive event-step emission. */
export type IEventsEmitCtx = {
  readonly ctx: IPageEmitCtx
  readonly state: INodeEmitState
  readonly handlerDeps: Set<string>
  readonly coreRuntime: string
  readonly browserRuntime: string
  readonly shellRuntime: string
  readonly wiringSpec: string
  readonly genRefName?: string
  readonly hasI18n: boolean
  readonly counter: { n: number }
}

/**
 * True when the scanned project contains at least one `messages` unit (so `wiring.ts` exports
 * `i18n`).
 */
export function projectHasI18n(project: IProject): boolean {
  for (const unit of project.units.values()) {
    if (unit.config.kind === 'messages') return true
  }
  return false
}

/**
 * Emits a value expression inside an event step (`$event`, `$item`, `$result`, `$error`, metadata
 * bindings such as `{ derive, select }`, `{ store, select }`, `{ $t }`, and nested
 * objects/arrays).
 */
export function emitStepValueWithScope(
  value: unknown,
  scope: IStepScopeVars,
  ectx?: IEventsEmitCtx
): string {
  if (isEventRef(value))
    return value.$event === true ? 'detail' : `(detail as any)?.[${JSON.stringify(value.$event)}]`
  if (isItemRef(value))
    return value.$item === true ? 'item' : `(item as any)?.[${JSON.stringify(value.$item)}]`
  if (isResultRef(value)) {
    const rv = scope.resultVar ?? 'undefined'
    if (value.$result === true) return rv
    // Dotted paths (`values.name`) read nested fields of the step result.
    return `(${rv} as any)${value.$result
      .split('.')
      .map((key) => `?.[${JSON.stringify(key)}]`)
      .join('')}`
  }
  if (isErrorRef(value)) {
    const ev = scope.errorVar ?? 'undefined'
    if (value.$error === true) return ev
    if (value.$error === 'message')
      return `(${ev} instanceof Error ? ${ev}.message : String(${ev} ?? ''))`
    return `(${ev} as any)?.[${JSON.stringify(value.$error)}]`
  }
  if (ectx !== undefined && isBinding(value)) {
    if ('store' in value) return emitLiveStoreRead(ectx, value.store, value.select)
    if ('hook' in value) {
      const hVar = `hook_${ident(value.hook)}`
      ectx.handlerDeps.add(hVar)
      return value.field ? `${hVar}?.${value.field}` : hVar
    }
    const liftVar = `stepVal_${ectx.counter.n++}`
    ectx.state.lines.push(`  const ${liftVar} = ${bindingExpr(ectx.ctx, ectx.state, value)}`)
    ectx.handlerDeps.add(liftVar)
    return liftVar
  }
  if (Array.isArray(value))
    return `[${value.map((item) => emitStepValueWithScope(item, scope, ectx)).join(', ')}]`
  if (value !== null && typeof value === 'object') {
    const entries = Object.entries(value).map(
      ([k, v]) => `${JSON.stringify(k)}: ${emitStepValueWithScope(v, scope, ectx)}`
    )
    return `{ ${entries.join(', ')} }`
  }
  return JSON.stringify(value ?? null)
}

/** Emits a live synchronous store field read expression inside an event handler. */
function emitLiveStoreRead(ectx: IEventsEmitCtx, storeId: string, selectPath: string): string {
  const { ctx, state, handlerDeps } = ectx
  /** Store variable reference matching its scope (`app`/`page`/`section`/`part`). */
  const storeVar = ensureStoreVar(ctx, state, storeId)
  if (storeScopeOf(ctx.project, storeId) !== 'app') handlerDeps.add(storeVar)
  /** Plugin store emitter, if this store uses `emit`. */
  const pluginStore = storeEmitterOf(ctx.project, storeId)
  /** Synchronous state snapshot expression. */
  let stateExpr: string
  if (pluginStore?.emitGetState !== undefined) {
    stateExpr = pluginStore.emitGetState({
      file: ctx.file,
      imports: ctx.imports,
      storeExpr: storeVar
    })
  } else if (pluginStore !== undefined) {
    const handle = pluginStore.emitEffectHandle({
      file: ctx.file,
      imports: ctx.imports,
      storeExpr: storeVar
    })
    stateExpr = `(${handle}).get()`
  } else if (isExternalSourceStore(ctx.project, storeId)) {
    stateExpr = `${storeVar}.getState()`
  } else {
    stateExpr = `${storeVar}.get()`
  }
  return buildPropertyAccess(`(${stateExpr} as any)`, selectPath, true)
}

/**
 * Emits one operand of a runtime step `when` condition (`$result`, `$error`, `$event`, `$item`,
 * bindings, literals).
 */
function emitRuntimeCondSide(ectx: IEventsEmitCtx, side: unknown, scope: IStepScopeVars): string {
  if (isResultRef(side) || isErrorRef(side) || isEventRef(side) || isItemRef(side)) {
    return emitStepValueWithScope(side, scope)
  }
  if (isBinding(side)) {
    if ('store' in side) return emitLiveStoreRead(ectx, side.store, side.select)
    if ('hook' in side) {
      const hVar = `hook_${ident(side.hook)}`
      ectx.handlerDeps.add(hVar)
      return side.field ? `${hVar}?.${side.field}` : hVar
    }
    const liftVar = `stepCond_${ectx.counter.n++}`
    ectx.state.lines.push(`  const ${liftVar} = ${bindingExpr(ectx.ctx, ectx.state, side)}`)
    ectx.handlerDeps.add(liftVar)
    return liftVar
  }
  return JSON.stringify(side)
}

/**
 * Emits the test of the `if` that guards a step with a `when` condition, evaluated inside an event
 * handler. A bare operand is emitted as is: the `if` coerces it to a boolean.
 */
export function emitRuntimeCondition(
  ectx: IEventsEmitCtx,
  cond: ICondition,
  scope: IStepScopeVars
): string {
  if (
    isResultRef(cond) ||
    isErrorRef(cond) ||
    isEventRef(cond) ||
    isItemRef(cond) ||
    isBinding(cond)
  ) {
    return emitRuntimeCondSide(ectx, cond, scope)
  }
  if ('$not' in cond) return `!(${emitRuntimeCondition(ectx, cond.$not, scope)})`
  if ('$and' in cond) {
    return `(${cond.$and.map((c) => emitRuntimeCondition(ectx, c, scope)).join(' && ')})`
  }
  if ('$or' in cond) {
    return `(${cond.$or.map((c) => emitRuntimeCondition(ectx, c, scope)).join(' || ')})`
  }
  const op = '$eq' in cond ? '===' : '!=='
  const [left, right] = '$eq' in cond ? cond.$eq : cond.$ne
  return `(${emitRuntimeCondSide(ectx, left, scope)} ${op} ${emitRuntimeCondSide(ectx, right, scope)})`
}

/** Emits a store field write statement (reused by `set` steps and `into` targets). */
export function emitStoreFieldWrite(
  ectx: IEventsEmitCtx,
  storeId: string,
  field: string,
  valueExpr: string
): string {
  const { ctx, state, handlerDeps, coreRuntime } = ectx
  const storeVar = ensureStoreVar(ctx, state, storeId)
  if (storeScopeOf(ctx.project, storeId) !== 'app') handlerDeps.add(storeVar)
  const pluginStore = storeEmitterOf(ctx.project, storeId)
  if (pluginStore !== undefined) {
    return pluginStore.emitSetField({
      file: ctx.file,
      imports: ctx.imports,
      storeExpr: storeVar,
      field,
      valueExpr
    })
  }
  if (isExternalSourceStore(ctx.project, storeId)) {
    ctx.imports.add(coreRuntime, 'setExternalField')
    return `setExternalField(${storeVar}, '${field}', ${valueExpr})`
  }
  return `${storeVar}.setField('${field}', ${valueExpr})`
}

/** Emits a store structural-sharing patch statement (built-in, external `source`, or plugin `emit`). */
export function emitStorePatchWrite(
  ectx: IEventsEmitCtx,
  storeId: string,
  opsExpr: string
): string {
  const { ctx, state, handlerDeps, coreRuntime } = ectx
  const storeVar = ensureStoreVar(ctx, state, storeId)
  if (storeScopeOf(ctx.project, storeId) !== 'app') handlerDeps.add(storeVar)
  const pluginStore = storeEmitterOf(ctx.project, storeId)
  if (pluginStore?.emitPatch !== undefined) {
    return pluginStore.emitPatch({
      file: ctx.file,
      imports: ctx.imports,
      storeExpr: storeVar,
      opsExpr
    })
  }
  if (pluginStore !== undefined) {
    const handle = pluginStore.emitEffectHandle({
      file: ctx.file,
      imports: ctx.imports,
      storeExpr: storeVar
    })
    return `(${handle}).patch?.(${opsExpr} as any)`
  }
  if (isExternalSourceStore(ctx.project, storeId)) {
    ctx.imports.add(coreRuntime, 'patchExternalStore')
    return `patchExternalStore(${storeVar}, ${opsExpr} as any)`
  }
  return `${storeVar}.patch(${opsExpr} as any)`
}
