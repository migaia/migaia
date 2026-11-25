/**
 * Behavior & derived-ARIA layer emitter (`framework/react/emitters/behavior.ts`, Browser R2/R3):
 * Derives `role`, `aria-modal`, `aria-labelledby`, `aria-describedby`, `aria-controls`, and
 * `aria-expanded` from `node.behavior`, and emits `useNodeBehavior` when focus trapping, focus
 * return, or Esc/outside dismissal is configured.
 */
import { chainOf, isBinding, type IBehaviorSpec, type IPageNode } from '@migaia/part-host'
import {
  RUNTIME_BEHAVIOR_HOOK,
  RUNTIME_BROWSER,
  RUNTIME_CORE,
  RUNTIME_SHELL,
  spec,
  type ILayerEmitter,
  type INodeEmitState,
  type IPageEmitCtx
} from '../layer-emitter.ts'
import { bindingExpr } from './bindings.ts'
import { emitStepList, projectHasI18n, type IEventsEmitCtx } from './events-control.ts'

/** Normalizes `behavior.dismiss` into explicit `{ esc, outside }` booleans. */
function resolveDismissFlags(dismiss: IBehaviorSpec['dismiss']): {
  readonly esc: boolean
  readonly outside: boolean
} {
  if (dismiss === true) return { esc: true, outside: true }
  if (dismiss !== undefined && typeof dismiss === 'object') {
    return { esc: dismiss.esc === true, outside: dismiss.outside === true }
  }
  return { esc: false, outside: false }
}

/** Emits an `onBehaviorDismiss` callback expression wired to `behavior.onDismiss`. */
function emitDismissHandler(
  ctx: IPageEmitCtx,
  state: INodeEmitState,
  node: IPageNode
): string | undefined {
  /** Configured dismiss event chain or effect-id shorthand. */
  const wiring = node.behavior?.onDismiss
  if (wiring === undefined) return undefined
  /** Normalized dismiss event chain. */
  const chain = chainOf(wiring)
  /** Reactive dependencies captured inside the dismiss callback. */
  const handlerDeps = new Set<string>(state.inTemplate ? ['item', 'itemIndex'] : [])
  /** Whether project declares i18n message catalogs. */
  const hasI18n = projectHasI18n(ctx.project)
  /** Runtime module specifiers for step emission. */
  const shellRuntime = spec(ctx.file, RUNTIME_SHELL)
  const wiringSpec = spec(ctx.file, ctx.wiringFile)
  /** Shared step emission context. */
  const ectx: IEventsEmitCtx = {
    ctx,
    state,
    handlerDeps,
    coreRuntime: spec(ctx.file, RUNTIME_CORE),
    browserRuntime: spec(ctx.file, RUNTIME_BROWSER),
    shellRuntime,
    wiringSpec,
    hasI18n,
    counter: { n: 0 }
  }
  /** Emitted statements executing the dismiss chain. */
  const stmts = emitStepList(ectx, chain.steps, {})
  ctx.imports.add(shellRuntime, 'reportAppError')
  /** Error forwarding call for unhandled rejections. */
  let reportCall = 'reportAppError(__unhandled)'
  if (hasI18n) {
    ctx.imports.add(wiringSpec, 'i18n')
    reportCall = 'reportAppError(__unhandled, i18n)'
  }
  ctx.imports.add('react', 'useCallback')
  /** Dependency list for `useCallback`. */
  const deps = `[${[...handlerDeps].join(', ')}]`
  const dismissBody = stmts.join('; ')
  const dismissDetailParam = /\bdetail\b/.test(dismissBody)
    ? 'detail?: unknown'
    : '_detail?: unknown'
  state.lines.push(
    `  const onBehaviorDismiss = useCallback(async (${dismissDetailParam}) => { try { ${dismissBody} } catch (__unhandled) { ${reportCall} } }, ${deps})`
  )
  return 'onBehaviorDismiss'
}

/** Layer emitter deriving ARIA attributes and `useNodeBehavior` calls from `node.behavior`. */
export const behaviorLayerEmitter: ILayerEmitter = {
  name: 'behavior',
  emit(ctx: IPageEmitCtx, state: INodeEmitState, node: IPageNode): void {
    /** Node behavior contract, if declared. */
    const behavior = node.behavior
    if (behavior === undefined) return

    if (behavior.role !== undefined) {
      state.extraAttrs.set('role', behavior.role)
      if (behavior.role === 'dialog') state.extraAttrs.set('aria-modal', true)
    }
    if (behavior.labelledBy !== undefined)
      state.extraAttrs.set('aria-labelledby', behavior.labelledBy)
    if (behavior.describedBy !== undefined)
      state.extraAttrs.set('aria-describedby', behavior.describedBy)
    if (behavior.controls !== undefined) state.extraAttrs.set('aria-controls', behavior.controls)
    if (behavior.open !== undefined) state.extraAttrs.set('aria-expanded', behavior.open)

    /** Resolved Escape and outside-click dismiss flags. */
    const dismiss = resolveDismissFlags(behavior.dismiss)
    /** True when runtime focus/layer/dismiss behavior must be attached to `obsRef`. */
    const needsBehaviorHook =
      behavior.focusTrap === true ||
      behavior.returnFocus === true ||
      dismiss.esc ||
      dismiss.outside ||
      behavior.onDismiss !== undefined

    if (!needsBehaviorHook) return

    state.needsObserverRef = true
    ctx.imports.add(spec(ctx.file, RUNTIME_BEHAVIOR_HOOK), 'useNodeBehavior')

    /** Boolean expression controlling whether the behavior overlay is currently active. */
    let openExpr = state.whenExpr !== undefined ? state.whenExpr : 'true'
    if (behavior.open !== undefined) {
      if (typeof behavior.open === 'boolean') {
        openExpr =
          state.whenExpr !== undefined
            ? `(${state.whenExpr} && ${String(behavior.open)})`
            : String(behavior.open)
      } else if (isBinding(behavior.open)) {
        state.lines.push(
          `  const behaviorOpen = Boolean(${bindingExpr(ctx, state, behavior.open)})`
        )
        openExpr =
          state.whenExpr !== undefined ? `(${state.whenExpr} && behaviorOpen)` : 'behaviorOpen'
      }
    }

    /** Optional emitted dismiss handler variable name. */
    const dismissVar = emitDismissHandler(ctx, state, node)
    /** Options object fields passed to `useNodeBehavior`. */
    const optsFields: string[] = [
      `id: ${JSON.stringify(node.id)}`,
      `open: ${openExpr}`,
      `escDismiss: ${dismiss.esc}`,
      `outsideDismiss: ${dismiss.outside}`,
      `focusTrap: ${behavior.focusTrap === true}`,
      `returnFocus: ${behavior.returnFocus === true}`
    ]
    if (dismissVar !== undefined) optsFields.push(`onDismiss: ${dismissVar}`)
    state.lines.push(`  useNodeBehavior(obsRef, { ${optsFields.join(', ')} })`)
  }
}
