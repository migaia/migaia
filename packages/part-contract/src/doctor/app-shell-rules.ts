/**
 * Rules of the application shell: the node `boundary` layer and the navigation and window arguments
 * of subscription chains. Every check reads the blueprint and catalog descriptions only, never
 * runtime state.
 */
import { BOUNDARY_RESERVED_PROPS, NavigateMode, SELF_TARGET, WindowEffect } from '../app-shell.ts'
import { isValueRef, valueRefKey, type ValueRefKey } from '../binding.ts'
import { catchEntries, eventEntries, type IEventEntry } from '../event-key.ts'
import { NAVIGATE_EFFECT } from '../platform-effects.ts'
import { isRecord } from '../record.ts'
import { defineRule, type IRuleContext } from '../rules.ts'
import { isDeferredSchedule } from '../state-schedule.ts'
import type { IModifierRef } from '../types.ts'
import { inTemplate } from './behavior-rules.ts'
import { target } from './shared.ts'

/** Rule ids of the application shell, each also its issue message key; eight fixed ids. */
export const AppShellRule = {
  boundaryFallbackFragment: 'boundary.fallback-fragment',
  boundaryPropReserved: 'boundary.prop-reserved',
  boundaryResetRef: 'boundary.reset-ref',
  navigateWindowFirst: 'navigate.window-first',
  navigateWindowQueue: 'navigate.window-queue',
  navigateHrefTarget: 'navigate.href-target',
  navigateTargetMode: 'navigate.target-mode',
  navigateReloadArgs: 'navigate.reload-args'
} as const

/** One application shell rule id. */
export type IAppShellRule = (typeof AppShellRule)[keyof typeof AppShellRule]

/** Both built-in phases. */
const BOTH = ['authored', 'resolved'] as const

/** Facet name issues of the `boundary` layer carry. */
const BOUNDARY_FACET = 'boundary'

/** Reference kinds a `resetOn` item may be: values a node can read while rendering. */
const RESET_REFS: ReadonlySet<ValueRefKey> = new Set([
  '$state',
  '$derive',
  '$item',
  '$resource',
  '$route',
  '$hook',
  '$t'
])

/** Modifiers that run the handler later than the event (outside the user activation); fixed two. */
const DEFERRING_MODIFIERS: ReadonlySet<string> = new Set(['debounce@1', 'throttle@1'])

/** Navigation args `reload` does not accept, in report order; fixed five. */
const RELOAD_FORBIDDEN = ['to', 'href', 'query', 'hash', 'state'] as const

/** One effect step of a subscription chain with its issue path. */
type IChainStep = {
  readonly handler: unknown
  readonly args: unknown
  readonly path: string
  readonly first: boolean
  /** Authored `schedule` of the step (the subscription's for the handler step). */
  readonly schedule: unknown
}

/** Reports one issue of `rule` on the node under check. */
function report(
  context: IRuleContext<unknown>,
  rule: IAppShellRule,
  facet: string,
  path: string
): void {
  context.report({ address: context.address as string, facet, path, messageKey: rule })
}

/** `boundary.fallback-fragment`: the fallback names an available fragment. */
function checkFallbackFragment(context: IRuleContext<unknown>): void {
  /** Fallback of the node's boundary. */
  const fallback = target(context).node.boundary?.fallback
  if (fallback !== undefined && context.catalog.get(fallback.fragment)?.kind !== 'fragment')
    report(context, AppShellRule.boundaryFallbackFragment, BOUNDARY_FACET, 'fallback.fragment')
}

/** `boundary.prop-reserved`: the fallback fragment declares no parameter named `error`/`boundary`. */
function checkReservedProps(context: IRuleContext<unknown>): void {
  /** Fallback of the node's boundary. */
  const fallback = target(context).node.boundary?.fallback
  if (fallback === undefined) return
  /** Declared parameters of the fragment. */
  const properties = context.catalog.get(fallback.fragment)?.args?.properties
  if (!isRecord(properties)) return
  // Bounded by BOUNDARY_RESERVED_PROPS (two names).
  if (BOUNDARY_RESERVED_PROPS.some((name) => Object.hasOwn(properties, name)))
    report(context, AppShellRule.boundaryPropReserved, BOUNDARY_FACET, 'fallback.fragment')
}

/** `boundary.reset-ref`: every `resetOn` item is a value reference a rendering node may read. */
function checkResetRefs(context: IRuleContext<unknown>): void {
  /** Reset references of the node's boundary. */
  const resetOn = target(context).node.boundary?.resetOn
  if (resetOn === undefined) return
  /** Whether `$item` is in scope. */
  const template = inTemplate(context, context.address as string)
  resetOn.forEach((item, position) => {
    /** Kind of the item when it is a reference. */
    const key = isValueRef(item) ? valueRefKey(item) : undefined
    if (key === undefined || !RESET_REFS.has(key) || (key === '$item' && !template))
      report(context, AppShellRule.boundaryResetRef, BOUNDARY_FACET, `resetOn.${position}`)
  })
}

/** Effect steps of one subscription: the handler, then each `then` step, then `catch`. */
function chainSteps(entry: IEventEntry): IChainStep[] {
  /** Subscription of the entry. */
  const subscription = entry.subscription
  /** Steps with their issue paths. */
  const steps: IChainStep[] = [
    {
      handler: subscription.handler,
      args: subscription.args,
      path: entry.key,
      first: true,
      schedule: subscription.schedule
    }
  ]
  if (Array.isArray(subscription.then))
    subscription.then.forEach((step, position) =>
      steps.push({
        handler: step.handler,
        args: step.args,
        path: `${entry.key}.then.${position}`,
        first: false,
        schedule: step.schedule
      })
    )
  for (const { step, suffix } of catchEntries(subscription, '.'))
    steps.push({
      handler: step.handler,
      args: step.args,
      path: `${entry.key}.${suffix}`,
      first: false,
      schedule: step.schedule
    })
  return steps
}

/** Literal `target` of navigation args: the text, `_self` when absent, undefined for a reference. */
function literalTarget(args: Record<string, unknown>): string | undefined {
  if (args.target === undefined) return SELF_TARGET
  return typeof args.target === 'string' ? args.target : undefined
}

/**
 * True when a step opens a window: the window open effect, or `router.navigate@1` with a literal
 * `target` other than `_self` (a reference target is not judged).
 */
function opensWindow(step: IChainStep): boolean {
  if (step.handler === WindowEffect.open) return true
  if (step.handler !== NAVIGATE_EFFECT || !isRecord(step.args)) return false
  /** Literal target. */
  const text = literalTarget(step.args)
  return text !== undefined && text !== SELF_TARGET
}

/** Id of a modifier reference. */
function modifierId(ref: IModifierRef): string {
  return typeof ref === 'string' ? ref : ref.id
}

/**
 * `navigate.window-first`: a window-opening step is the first step, its subscription has no
 * deferring modifier and the step has no deferring `schedule`, so the browser call that opens the
 * window runs inside the user activation.
 */
function checkWindowFirst(context: IRuleContext<unknown>): void {
  for (const entry of eventEntries(target(context).node.facets?.events))
    for (const step of chainSteps(entry)) {
      if (!opensWindow(step)) continue
      if (!step.first) report(context, AppShellRule.navigateWindowFirst, 'events', step.path)
      else if (
        isDeferredSchedule(step.schedule) ||
        (entry.subscription.modifiers ?? []).some((ref) => DEFERRING_MODIFIERS.has(modifierId(ref)))
      )
        report(context, AppShellRule.navigateWindowFirst, 'events', step.path)
    }
}

/**
 * `navigate.window-queue`: a subscription whose chain opens a window does not use `concurrency:
 * 'queue'` and no step of it carries a deferring `schedule`: a queued or deferred run may start
 * after the user activation expired.
 */
function checkWindowQueue(context: IRuleContext<unknown>): void {
  for (const entry of eventEntries(target(context).node.facets?.events)) {
    /** Steps of the chain. */
    const steps = chainSteps(entry)
    if (!steps.some(opensWindow)) continue
    if (
      entry.subscription.concurrency === 'queue' ||
      steps.some((step) => isDeferredSchedule(step.schedule))
    )
      report(context, AppShellRule.navigateWindowQueue, 'events', entry.key)
  }
}

/** `router.navigate@1` steps of the node with record args, for the argument rules. */
function navigateSteps(context: IRuleContext<unknown>): IChainStep[] {
  /** Collected steps. */
  const steps: IChainStep[] = []
  for (const entry of eventEntries(target(context).node.facets?.events))
    for (const step of chainSteps(entry))
      if (step.handler === NAVIGATE_EFFECT && isRecord(step.args)) steps.push(step)
  return steps
}

/** `navigate.href-target`: `href` only with a window target or `mode: 'assign'`. */
function checkHrefTarget(context: IRuleContext<unknown>): void {
  for (const step of navigateSteps(context)) {
    /** Args of the step. */
    const args = step.args as Record<string, unknown>
    if (args.href === undefined) continue
    /** Literal target. */
    const text = literalTarget(args)
    if (text === undefined || text !== SELF_TARGET) continue
    if (
      args.mode === NavigateMode.assign ||
      (args.mode !== undefined && typeof args.mode !== 'string')
    )
      continue
    report(context, AppShellRule.navigateHrefTarget, 'events', `${step.path}.args.href`)
  }
}

/** `navigate.target-mode`: a window target navigates with `push` only. */
function checkTargetMode(context: IRuleContext<unknown>): void {
  for (const step of navigateSteps(context)) {
    /** Args of the step. */
    const args = step.args as Record<string, unknown>
    /** Literal target. */
    const text = literalTarget(args)
    if (text === undefined || text === SELF_TARGET) continue
    if (typeof args.mode === 'string' && args.mode !== NavigateMode.push)
      report(context, AppShellRule.navigateTargetMode, 'events', `${step.path}.args.mode`)
  }
}

/** `navigate.reload-args`: `mode: 'reload'` takes no target, query, hash or state. */
function checkReloadArgs(context: IRuleContext<unknown>): void {
  for (const step of navigateSteps(context)) {
    /** Args of the step. */
    const args = step.args as Record<string, unknown>
    if (args.mode !== NavigateMode.reload) continue
    // Bounded by RELOAD_FORBIDDEN (five names).
    for (const name of RELOAD_FORBIDDEN)
      if (args[name] !== undefined)
        report(context, AppShellRule.navigateReloadArgs, 'events', `${step.path}.args.${name}`)
  }
}

/** One part-scope error rule of both phases. */
function shellRule(id: IAppShellRule, check: (context: IRuleContext<unknown>) => void) {
  return defineRule({
    id,
    scope: 'part',
    phase: BOTH,
    severity: 'error',
    check
  })
}

/** Application shell rules; eight rules. */
export const appShellRules = [
  shellRule(AppShellRule.boundaryFallbackFragment, checkFallbackFragment),
  shellRule(AppShellRule.boundaryPropReserved, checkReservedProps),
  shellRule(AppShellRule.boundaryResetRef, checkResetRefs),
  shellRule(AppShellRule.navigateWindowFirst, checkWindowFirst),
  shellRule(AppShellRule.navigateWindowQueue, checkWindowQueue),
  shellRule(AppShellRule.navigateHrefTarget, checkHrefTarget),
  shellRule(AppShellRule.navigateTargetMode, checkTargetMode),
  shellRule(AppShellRule.navigateReloadArgs, checkReloadArgs)
]
