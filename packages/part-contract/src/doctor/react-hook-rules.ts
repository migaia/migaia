/**
 * Rules of the hook contract: built-in React hooks (`react.*@1`), the subscription `transition`
 * field and node part state (`state`, `part.dispatch@1`).
 */
import type { IAddressIndex } from '../address.ts'
import { pointerToken, valueRefKey } from '../binding.ts'
import { catchEntries, eventEntries, type IEventEntry } from '../event-key.ts'
import { HOOK_CLEANUP_EVENT, hookUses, parseHookEvent, ReactHook, type IHookUse } from '../hooks.ts'
import { PART_STATE_ASSIGN } from '../part-state.ts'
import { COMMAND_META_KEY } from '../platform/command-descriptors.ts'
import { PlatformEffect } from '../platform-effects.ts'
import { literalStatePath, patchOperations } from '../state-schedule.ts'
import { isRecord } from '../record.ts'
import { defineRule, type IRuleContext } from '../rules.ts'
import { StateSource, stateSourceOf } from '../state-source.ts'
import type { IPartAddress, IPartNode } from '../types.ts'
import { target } from './shared.ts'

/** Both built-in phases. */
const BOTH = ['authored', 'resolved'] as const

/** Hooks whose `deps` argument must list value references; fixed six entries. */
const DEPS_HOOKS: ReadonlySet<string> = new Set([
  ReactHook.memo,
  ReactHook.callback,
  ReactHook.effect,
  ReactHook.layoutEffect,
  ReactHook.insertionEffect,
  ReactHook.imperativeHandle
])

/** Hook events of an effect-class hook that carry its setup and cleanup; fixed two. */
const EFFECT_EVENTS: ReadonlySet<string> = new Set(['run', HOOK_CLEANUP_EVENT])

/** Prefixes of a `part.set-state@1` path that address a hook instead of a state namespace. */
const HOOK_PATH_PREFIXES = ['hook.', '$hook'] as const

/** One step of a subscription chain with the pointer base of its fields. */
type IChainStepAt = {
  readonly step: Readonly<Record<string, unknown>>
  readonly base: string
}

/** Reports one issue on the node under check; the message key is the rule id. */
function report(
  context: IRuleContext<unknown>,
  facet: string,
  path: string,
  messageKey: string
): void {
  context.report({ address: context.address as string, facet, path, messageKey })
}

/**
 * Steps of a subscription with their pointer bases: the subscription itself (base: the event key),
 * each `then` step and the `catch` step, in run order.
 */
function chainSteps(entry: IEventEntry): IChainStepAt[] {
  /** Subscription of the entry. */
  const subscription = entry.subscription as unknown as Readonly<Record<string, unknown>>
  /** Steps in run order. */
  const steps: IChainStepAt[] = [{ step: subscription, base: entry.key }]
  if (Array.isArray(subscription.then))
    subscription.then.forEach((step: unknown, index: number) => {
      if (isRecord(step)) steps.push({ step, base: `${entry.key}/then/${index}` })
    })
  for (const located of catchEntries(entry.subscription))
    steps.push({
      step: located.step as unknown as Readonly<Record<string, unknown>>,
      base: `${entry.key}/${located.suffix}`
    })
  return steps
}

/**
 * Literal state paths a step writes with their pointers: the `part.set-state@1` path, or each
 * literal operation path of `state.patch@1`.
 */
function writtenPaths(
  step: Readonly<Record<string, unknown>>,
  base: string
): { readonly path: string; readonly pointer: string }[] {
  if (step.handler === PlatformEffect.setState) {
    /** Literal path of the write. */
    const path = literalArg(step, 'path')
    return path === undefined ? [] : [{ path, pointer: `${base}/args/path` }]
  }
  if (step.handler !== PlatformEffect.statePatch) return []
  /** Located literal operation paths. */
  const found: { readonly path: string; readonly pointer: string }[] = []
  patchOperations(step.args).forEach((op, index) => {
    /** Literal path of the operation. */
    const path = literalStatePath(op.path)
    if (path !== undefined) found.push({ path, pointer: `${base}/args/ops/${index}/path` })
  })
  return found
}

/** Literal string field of a step's args; undefined when absent or not a literal string. */
function literalArg(step: Readonly<Record<string, unknown>>, field: string): string | undefined {
  /** Field value. */
  const value = isRecord(step.args) ? step.args[field] : undefined
  return typeof value === 'string' ? value : undefined
}

/**
 * Hook item named `name` seen from a node: the node's own item first, then the nearest ancestor's
 * (same blueprint). Cost is the node depth.
 */
function findHookUse(
  index: IAddressIndex,
  address: IPartAddress,
  node: IPartNode,
  name: string
): IHookUse | undefined {
  /** Local item. */
  const local = hookUses(node).find((use) => use.as === name)
  if (local !== undefined) return local
  /** Ancestor under check. */
  let current = index.get(address)?.parent
  while (current !== undefined) {
    /** Indexed ancestor. */
    const entry = index.get(current)
    if (entry === undefined) return undefined
    /** Item of the ancestor. */
    const found = hookUses(entry.node).find((use) => use.as === name)
    if (found !== undefined) return found
    current = entry.parent
  }
  return undefined
}

/** Hook id `name` resolves to from the node under check, or undefined. */
function hookIdOf(context: IRuleContext<unknown>, name: string): string | undefined {
  /** Node under check. */
  const { node, address } = target(context)
  return findHookUse(context.index, address, node, name)?.use
}

/** True when a `part.hook.call@1` step calls `action` on a hook of id `hookId`. */
function callsHookAction(
  context: IRuleContext<unknown>,
  step: Readonly<Record<string, unknown>>,
  action: string,
  hookId: string
): boolean {
  if (step.handler !== PlatformEffect.hookCall || literalArg(step, 'action') !== action)
    return false
  /** Hook name the call targets. */
  const as = literalArg(step, 'as')
  return as !== undefined && hookIdOf(context, as) === hookId
}

/**
 * True when a chain step writes state: `part.set-state@1`, `part.dispatch@1`, a `react.state@1`
 * `set`, an `into` path, or a write command effect.
 */
function writesState(context: IRuleContext<unknown>, step: Readonly<Record<string, unknown>>) {
  if (step.handler === PlatformEffect.setState || step.handler === PlatformEffect.dispatch)
    return true
  if (step.into !== undefined) return true
  if (callsHookAction(context, step, 'set', ReactHook.state)) return true
  /** Command meta of the handler. */
  const command = context.catalog.get(String(step.handler))?.meta?.[COMMAND_META_KEY]
  return isRecord(command) && command.kind === 'write'
}

/** `transition` names a `react.transition@1` hook of this node or an ancestor. */
function checkTransitionHook(context: IRuleContext<unknown>): void {
  for (const entry of eventEntries(target(context).node.facets?.events)) {
    /** Named transition hook. */
    const name = entry.subscription.transition
    if (name !== undefined && hookIdOf(context, name) !== ReactHook.transition)
      report(context, 'events', entry.key, 'subscription.transition-hook')
  }
}

/** A `transition` chain writing a `context` namespace is not a transition. */
function checkTransitionContextWrite(context: IRuleContext<unknown>): void {
  /** State namespaces the host registered. */
  const stores = context.catalog.stores?.() ?? []
  for (const entry of eventEntries(target(context).node.facets?.events)) {
    if (entry.subscription.transition === undefined) continue
    for (const { step, base } of chainSteps(entry))
      for (const { path, pointer } of writtenPaths(step, base)) {
        /** Namespace of the path. */
        const namespace = path.split('.', 1)[0] as string
        if (stateSourceOf(namespace, stores) === StateSource.context)
          report(context, 'events', pointer, 'subscription.transition-context-write')
      }
  }
}

/** Chains of a `react.insertionEffect@1` hook's `run`/`cleanup` events write no state. */
function checkInsertionEffectWrites(context: IRuleContext<unknown>): void {
  /** Node under check. */
  const { node } = target(context)
  for (const entry of eventEntries(node.facets?.events)) {
    /** Hook event of the subscription. */
    const hookEvent = parseHookEvent(entry.name)
    if (hookEvent === undefined || !EFFECT_EVENTS.has(hookEvent.event)) continue
    if (hookUses(node).find((use) => use.as === hookEvent.as)?.use !== ReactHook.insertionEffect)
      continue
    if (chainSteps(entry).some(({ step }) => writesState(context, step)))
      report(context, 'events', entry.key, 'hook.insertion-effect-writes')
  }
}

/** `react.optimistic@1` `add` outside a `transition` subscription. */
function checkOptimisticOutsideTransition(context: IRuleContext<unknown>): void {
  for (const entry of eventEntries(target(context).node.facets?.events)) {
    if (entry.subscription.transition !== undefined) continue
    if (
      chainSteps(entry).some(({ step }) =>
        callsHookAction(context, step, 'add', ReactHook.optimistic)
      )
    )
      report(context, 'events', entry.key, 'hook.optimistic-outside-transition')
  }
}

/** True when a literal `part.set-state@1` path addresses a hook or a `react.state@1` name. */
function targetsHookState(context: IRuleContext<unknown>, path: string): boolean {
  if (HOOK_PATH_PREFIXES.some((prefix) => path.startsWith(prefix))) return true
  return hookIdOf(context, path.split('.', 1)[0] as string) === ReactHook.state
}

/** `part.set-state@1` cannot write a `react.state@1` hook. */
function checkStateWrite(context: IRuleContext<unknown>): void {
  for (const entry of eventEntries(target(context).node.facets?.events))
    for (const { step, base } of chainSteps(entry))
      for (const { path, pointer } of writtenPaths(step, base))
        if (targetsHookState(context, path)) report(context, 'events', pointer, 'hook.state-write')
}

/** `deps` of the dependency-taking React hooks lists value references only. */
function checkDepsRef(context: IRuleContext<unknown>): void {
  hookUses(target(context).node).forEach((use, index) => {
    if (!DEPS_HOOKS.has(use.use)) return
    /** Authored dependency list. */
    const deps: unknown = use.args?.deps
    /** Pointer of the field. */
    const pointer = `/hooks/${index}/args/deps`
    if (deps === undefined) return
    if (!Array.isArray(deps)) return report(context, 'hooks', pointer, 'hook.deps-ref')
    deps.forEach((item: unknown, at: number) => {
      if (valueRefKey(item) === undefined)
        report(context, 'hooks', `${pointer}/${at}`, 'hook.deps-ref')
    })
  })
}

/** A node `state.reducer` names a reducer descriptor of the catalog. */
function checkReducerUnknown(context: IRuleContext<unknown>): void {
  /** Declared reducer id. */
  const reducer = target(context).node.state?.reducer
  if (reducer !== undefined && context.catalog.get(reducer)?.kind !== 'reducer')
    report(context, 'state', '/state/reducer', 'state.reducer-unknown')
}

/**
 * Action types a node accepts: its reducer's declared actions plus the reserved `assign`; only
 * `assign` without a reducer; undefined when the reducer is unknown (reported elsewhere).
 */
function acceptedActions(
  context: IRuleContext<unknown>,
  node: IPartNode | undefined
): ReadonlySet<string> | undefined {
  /** Declared reducer id. */
  const reducer = node?.state?.reducer
  if (reducer === undefined) return new Set([PART_STATE_ASSIGN])
  /** Reducer descriptor. */
  const descriptor = context.catalog.get(reducer)
  if (descriptor?.kind !== 'reducer') return undefined
  return new Set([PART_STATE_ASSIGN, ...Object.keys(descriptor.actions ?? {})])
}

/** A literal `part.dispatch@1` type is declared by the target node's reducer. */
function checkReducerAction(context: IRuleContext<unknown>): void {
  /** Node under check. */
  const { node } = target(context)
  for (const entry of eventEntries(node.facets?.events))
    for (const { step, base } of chainSteps(entry)) {
      if (step.handler !== PlatformEffect.dispatch) continue
      /** Literal action type. */
      const type = literalArg(step, 'type')
      /** Authored target node, if any. */
      const other = isRecord(step.args) ? step.args.node : undefined
      if (type === undefined || (other !== undefined && typeof other !== 'string')) continue
      /** Node whose reducer receives the action. */
      const receiver = other === undefined ? node : context.index.get(other)?.node
      /** Accepted types of the receiver. */
      const accepted = acceptedActions(context, receiver)
      if (accepted !== undefined && !accepted.has(type))
        report(context, 'events', `${base}/args/${pointerToken('type')}`, 'state.reducer-action')
    }
}

/** Builds one part-scope rule of this file. */
function partRule(
  id: string,
  check: (context: IRuleContext<unknown>) => void,
  severity: 'error' | 'warning' = 'error'
) {
  return defineRule({ id, scope: 'part', phase: BOTH, severity, check })
}

/** Built-in React hook, transition and part-state rules; eight rules in total. */
export const reactHookRules = [
  partRule('hook.insertion-effect-writes', checkInsertionEffectWrites),
  partRule('hook.optimistic-outside-transition', checkOptimisticOutsideTransition, 'warning'),
  partRule('hook.state-write', checkStateWrite),
  partRule('hook.deps-ref', checkDepsRef),
  partRule('subscription.transition-hook', checkTransitionHook),
  partRule('subscription.transition-context-write', checkTransitionContextWrite, 'warning'),
  partRule('state.reducer-unknown', checkReducerUnknown),
  partRule('state.reducer-action', checkReducerAction)
]
