/**
 * Event-chain control-flow & step emitter helpers (`framework/react/emitters/events-control.ts`):
 * Emits step-level `when`/`else`, `into`, `then` (`$result`), `catch` (`$error`), `resource`,
 * `invalidate`, `patch`, `dialog`, and per-event generation stale guards.
 */
import type { ICatchClause, IEventChain, IStep } from '@migaia/part-host'
import {
  ensureStoreVar,
  ident,
  isEventRef,
  scopedStoresOfEffect,
  storeEmitterOf,
  storeScopeOf
} from '../layer-emitter.ts'
import { emitAllStep, emitDownloadStep, emitTransactionStep } from './events-steps.ts'
import { emitSetFieldExpr } from './form-scope-emit.ts'
import {
  emitRuntimeCondition,
  emitStepValueWithScope,
  emitStoreFieldWrite,
  emitStorePatchWrite,
  type IEventsEmitCtx,
  type IStepScopeVars
} from './events-values.ts'

export {
  emitStepValueWithScope,
  projectHasI18n,
  type IEventsEmitCtx,
  type IStepScopeVars
} from './events-values.ts'

/** Recursively checks whether any step in `steps` requires a mounted/generation stale guard. */
function stepsNeedStaleGuard(steps: readonly IStep[]): boolean {
  for (const step of steps) {
    if (
      'effect' in step ||
      'resource' in step ||
      'dialog' in step ||
      'clipboard' in step ||
      'download' in step ||
      'all' in step ||
      'submitForm' in step ||
      'validateForm' in step ||
      'transaction' in step ||
      step.into !== undefined ||
      step.then !== undefined ||
      step.catch !== undefined ||
      (step.schedule !== undefined && step.schedule !== 'sync')
    ) {
      return true
    }
    if (step.else !== undefined && stepsNeedStaleGuard(step.else)) return true
  }
  return false
}

/** True when an event chain performs async/awaitable work or control-flow needing a stale guard. */
export function chainNeedsStaleGuard(chain: IEventChain): boolean {
  return stepsNeedStaleGuard(chain.steps)
}

/** Emits the stale-result guard statement for the active event generation, if enabled. */
function staleGuardStmt(ectx: IEventsEmitCtx): string | undefined {
  if (ectx.genRefName === undefined) return undefined
  return `if (!mountedRef.current || ${ectx.genRefName}.current !== __gen) return`
}

/**
 * Emits the core expression/statement for one event step and reports whether it awaits or returns a
 * value.
 */
function emitPrimaryAction(
  ectx: IEventsEmitCtx,
  step: IStep,
  scope: IStepScopeVars
):
  | { readonly expr: string; readonly awaited: boolean; readonly producesValue: boolean }
  | undefined {
  const { ctx, state, handlerDeps, coreRuntime, shellRuntime, wiringSpec } = ectx
  for (const layer of ctx.layerEmitters) {
    if (layer.emitStep === undefined) continue
    const pluginStmt = layer.emitStep(ctx, state, step)
    if (typeof pluginStmt === 'string')
      return { expr: pluginStmt, awaited: false, producesValue: false }
    if (pluginStmt !== undefined) return pluginStmt
  }
  if ('effect' in step) {
    ctx.imports.add(wiringSpec, `run_${ident(step.effect)}`)
    const argExpr =
      step.args !== undefined ? emitStepValueWithScope(step.args, scope, ectx) : 'detail'
    const scopedStores = scopedStoresOfEffect(ctx.project, step.effect)
    if (scopedStores.length === 0) {
      const sigArg = scope.signalVar !== undefined ? `, ${scope.signalVar}` : ''
      return {
        expr: `await run_${ident(step.effect)}(${argExpr}${sigArg})`,
        awaited: true,
        producesValue: true
      }
    }
    const scopedEntries: string[] = []
    for (const s of scopedStores) {
      const storeVar = ensureStoreVar(ctx, state, s)
      handlerDeps.add(storeVar)
      scopedEntries.push(`'${s}': ${storeVar}`)
    }
    const sigArg = scope.signalVar !== undefined ? `, ${scope.signalVar}` : ''
    return {
      expr: `await run_${ident(step.effect)}(${argExpr}, { ${scopedEntries.join(', ')} }${sigArg})`,
      awaited: true,
      producesValue: true
    }
  }
  if ('resource' in step) {
    const dot = step.resource.indexOf('.')
    const resId = dot > 0 ? step.resource.slice(0, dot) : step.resource
    const opName = dot > 0 ? step.resource.slice(dot + 1) : ''
    const resVar = `resource_${ident(resId)}`
    ctx.imports.add(wiringSpec, resVar)
    const callArg = step.args !== undefined ? emitStepValueWithScope(step.args, scope, ectx) : ''
    return {
      expr: `await (${resVar} as any)[${JSON.stringify(opName)}](${callArg})`,
      awaited: true,
      producesValue: true
    }
  }
  if ('dialog' in step) {
    ctx.imports.add(shellRuntime, 'openAppDialog')
    const fields: string[] = [`dialog: ${JSON.stringify(step.dialog)}`]
    if (step.args !== undefined)
      fields.push(`args: ${emitStepValueWithScope(step.args, scope, ectx)}`)
    if (step.title !== undefined)
      fields.push(`title: ${emitStepValueWithScope(step.title, scope, ectx)}`)
    if (step.message !== undefined)
      fields.push(`message: ${emitStepValueWithScope(step.message, scope, ectx)}`)
    if (step.confirmLabel !== undefined)
      fields.push(`confirmLabel: ${emitStepValueWithScope(step.confirmLabel, scope, ectx)}`)
    if (step.cancelLabel !== undefined)
      fields.push(`cancelLabel: ${emitStepValueWithScope(step.cancelLabel, scope, ectx)}`)
    return {
      expr: `await openAppDialog({ ${fields.join(', ')} })`,
      awaited: true,
      producesValue: true
    }
  }
  if ('invalidate' in step) {
    ctx.imports.add(coreRuntime, 'invalidateResourceTags')
    return {
      expr: `invalidateResourceTags(${JSON.stringify(step.invalidate)})`,
      awaited: false,
      producesValue: false
    }
  }
  if ('patch' in step) {
    const opsExpr = emitStepValueWithScope(step.patch.ops, scope, ectx)
    return {
      expr: emitStorePatchWrite(ectx, step.patch.store, opsExpr),
      awaited: false,
      producesValue: false
    }
  }
  if ('locale' in step) {
    ctx.imports.add(wiringSpec, 'i18n')
    const valExpr = isEventRef(step.locale) ? 'String(detail ?? "")' : JSON.stringify(step.locale)
    return { expr: `i18n.setLocale(${valExpr})`, awaited: false, producesValue: false }
  }
  if ('theme' in step) {
    ctx.imports.add(ectx.browserRuntime, 'themeFeature')
    const valExpr =
      typeof step.theme === 'string'
        ? JSON.stringify(step.theme)
        : `String(${emitStepValueWithScope(step.theme, scope, ectx)} ?? "")`
    return { expr: `themeFeature.setTheme(${valExpr})`, awaited: false, producesValue: false }
  }
  if ('title' in step) {
    ctx.imports.add(ectx.browserRuntime, 'setPageTitle')
    const valExpr =
      typeof step.title === 'string'
        ? JSON.stringify(step.title)
        : `String(${emitStepValueWithScope(step.title, scope, ectx)} ?? "")`
    return { expr: `setPageTitle(${valExpr})`, awaited: false, producesValue: false }
  }
  if ('clipboard' in step) {
    if (step.clipboard.read === true) {
      ctx.imports.add(ectx.browserRuntime, 'readClipboard')
      return { expr: 'await readClipboard()', awaited: true, producesValue: true }
    }
    ctx.imports.add(ectx.browserRuntime, 'copyClipboard')
    const valExpr =
      typeof step.clipboard.write === 'string'
        ? JSON.stringify(step.clipboard.write)
        : `String(${emitStepValueWithScope(step.clipboard.write, scope, ectx)} ?? "")`
    return { expr: `await copyClipboard(${valExpr})`, awaited: true, producesValue: true }
  }
  if ('scrollTo' in step) {
    ctx.imports.add(ectx.browserRuntime, 'scrollWindow')
    const argExpr = emitStepValueWithScope(step.scrollTo, scope, ectx)
    return { expr: `scrollWindow(${argExpr})`, awaited: false, producesValue: false }
  }
  if ('dispatch' in step) {
    const storeVar = ensureStoreVar(ctx, state, step.dispatch.store)
    if (storeScopeOf(ctx.project, step.dispatch.store) !== 'app') handlerDeps.add(storeVar)
    const payloadExpr =
      step.payload !== undefined ? emitStepValueWithScope(step.payload, scope, ectx) : undefined
    const pluginStore = storeEmitterOf(ctx.project, step.dispatch.store)
    if (pluginStore?.emitDispatch !== undefined) {
      return {
        expr: pluginStore.emitDispatch({
          file: ctx.file,
          imports: ctx.imports,
          storeExpr: storeVar,
          actionType: step.dispatch.type,
          payloadExpr
        }),
        awaited: false,
        producesValue: true
      }
    }
    const payloadPart = payloadExpr !== undefined ? `, payload: ${payloadExpr}` : ''
    return {
      expr: `${storeVar}.dispatch({ type: ${JSON.stringify(step.dispatch.type)}${payloadPart} })`,
      awaited: false,
      producesValue: false
    }
  }
  if ('download' in step) return emitDownloadStep(ectx, step, scope)
  if ('all' in step) return emitAllStep(ectx, step, scope, emitStepList)
  if ('transaction' in step) return emitTransactionStep(ectx, step, scope, emitStepList)
  if ('setField' in step) {
    /** Emitted step value written into the form field. */
    const fieldValue = emitStepValueWithScope(step.setField.value, scope, ectx)
    return {
      expr: emitSetFieldExpr(
        ctx,
        state,
        step.setField.field,
        fieldValue,
        step.setField.onlyIfPristine === true
      ),
      awaited: false,
      producesValue: false
    }
  }
  if ('set' in step) {
    const valueExpr = emitStepValueWithScope(step.value, scope, ectx)
    return {
      expr: emitStoreFieldWrite(ectx, step.set.store, step.set.select, valueExpr),
      awaited: false,
      producesValue: false
    }
  }
  return undefined
}

/**
 * Emits the `catch (__err)` dispatch block for `step.catch`, rethrowing unmatched errors to outer
 * handler.
 */
function emitCatchBlock(
  ectx: IEventsEmitCtx,
  clauses: readonly ICatchClause[],
  scope: IStepScopeVars
): { readonly errVar: string; readonly body: string } {
  const id = ectx.counter.n++
  const errVar = `__err_${id}`
  const codeVar = `__code_${id}`
  const guard = staleGuardStmt(ectx)
  const coded: ICatchClause[] = []
  let catchAll: ICatchClause | undefined
  for (const clause of clauses) {
    if (clause.code !== undefined) coded.push(clause)
    else if (catchAll === undefined) catchAll = clause
  }
  const catchScope: IStepScopeVars = { ...scope, errorVar: errVar }
  const parts: string[] = []
  if (guard !== undefined) parts.push(guard)
  if (coded.length === 0) {
    if (catchAll !== undefined) {
      parts.push(...emitStepList(ectx, catchAll.steps, catchScope))
    } else {
      parts.push(`throw ${errVar}`)
    }
    return { errVar, body: parts.join('; ') }
  }
  parts.push(`const ${codeVar} = (${errVar} as any)?.code`)
  const branches: string[] = []
  for (let i = 0; i < coded.length; i += 1) {
    const clause = coded[i]
    const kw = i === 0 ? 'if' : 'else if'
    const body = emitStepList(ectx, clause.steps, catchScope).join('; ')
    branches.push(`${kw} (${codeVar} === ${JSON.stringify(clause.code)}) { ${body} }`)
  }
  const fallbackBody =
    catchAll !== undefined
      ? emitStepList(ectx, catchAll.steps, catchScope).join('; ')
      : `throw ${errVar}`
  branches.push(`else { ${fallbackBody} }`)
  parts.push(branches.join(' '))
  return { errVar, body: parts.join('; ') }
}

/** Emits one step's execution statements (excluding outer `when`/`else`). */
function emitStepCore(ectx: IEventsEmitCtx, step: IStep, scope: IStepScopeVars): string[] {
  const stmts: string[] = []
  const guard = staleGuardStmt(ectx)
  if (step.schedule && step.schedule !== 'sync') {
    ectx.ctx.imports.add(ectx.browserRuntime, 'waitSchedule')
    stmts.push(`await waitSchedule(${JSON.stringify(step.schedule)})`)
    if (guard !== undefined) stmts.push(guard)
  }
  const action = emitPrimaryAction(ectx, step, scope)
  const needsResult = step.into !== undefined || step.then !== undefined
  let resVar: string | undefined
  if (action !== undefined) {
    if (needsResult) {
      resVar = `__res_${ectx.counter.n++}`
      if (action.producesValue) {
        stmts.push(`const ${resVar}: unknown = ${action.expr}`)
      } else {
        stmts.push(action.expr, `const ${resVar}: unknown = undefined`)
      }
    } else {
      stmts.push(action.expr)
    }
    if (action.awaited && guard !== undefined) stmts.push(guard)
  } else if (needsResult) {
    resVar = `__res_${ectx.counter.n++}`
    stmts.push(`const ${resVar}: unknown = undefined`)
  }
  if (step.into !== undefined && resVar !== undefined) {
    stmts.push(emitStoreFieldWrite(ectx, step.into.store, step.into.select, resVar))
  }
  if (step.then !== undefined) {
    stmts.push(...emitStepList(ectx, step.then, { ...scope, resultVar: resVar }))
  }
  if (step.catch !== undefined) {
    const caught = emitCatchBlock(ectx, step.catch, scope)
    return [`try { ${stmts.join('; ')} } catch (${caught.errVar}) { ${caught.body} }`]
  }
  return stmts
}

/**
 * Recursively emits an ordered list of event-chain steps with `when`/`else`, `into`, `then`, and
 * `catch`.
 */
export function emitStepList(
  ectx: IEventsEmitCtx,
  steps: readonly IStep[],
  scope: IStepScopeVars
): string[] {
  const out: string[] = []
  for (const step of steps) {
    const coreStmts = emitStepCore(ectx, step, scope)
    if (step.when !== undefined) {
      const condExpr = emitRuntimeCondition(ectx, step.when, scope)
      if (step.else !== undefined && step.else.length > 0) {
        const elseStmts = emitStepList(ectx, step.else, scope)
        out.push(`if (${condExpr}) { ${coreStmts.join('; ')} } else { ${elseStmts.join('; ')} }`)
      } else {
        out.push(`if (${condExpr}) { ${coreStmts.join('; ')} }`)
      }
    } else {
      out.push(...coreStmts)
    }
  }
  return out
}
