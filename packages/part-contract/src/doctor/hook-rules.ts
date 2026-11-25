/**
 * Rules of the node `hooks` layer, `$hook` references, hook event subscriptions and subscription
 * concurrency.
 */
import type { IAddressIndex } from '../address.ts'
import {
  argRefs,
  conditionLeaves,
  isConditionOperator,
  pointerToken,
  valueRefKey
} from '../binding.ts'
import type { ILocatedRef } from '../binding.ts'
import { catchEntries, catchSteps, eventEntries } from '../event-key.ts'
import {
  HOOK_TARGET_LIST_MESSAGE,
  HOOK_UNKNOWN_RULE,
  hookElementSchemas,
  hookUses,
  isHookElementGlobal,
  isHookName,
  parseHookEvent,
  type IHookUse
} from '../hooks.ts'
import { COMMAND_META_KEY } from '../platform/command-descriptors.ts'
import { PlatformEffect } from '../platform-effects.ts'
import { isRecord } from '../record.ts'
import { defineRule, type IRuleContext } from '../rules.ts'
import type { IDescriptor, IEventSubscription, IPartAddress, IPartNode } from '../types.ts'
import { target } from './shared.ts'

/** Both built-in phases. */
const BOTH = ['authored', 'resolved'] as const

/** Value layers whose top-level values may read hooks; fixed size five. */
const VALUE_LAYERS = ['props', 'attrs', 'aria', 'data', 'style'] as const

/** Meta key of generated http-api definitions; an effect carrying it is an http write. */
const HTTP_META_KEY = 'part.http'

/** Reports one issue on the node under check; the message key is the rule id. */
function report(
  context: IRuleContext<unknown>,
  facet: string,
  path: string,
  messageKey: string
): void {
  context.report({ address: context.address as string, facet, path, messageKey })
}

/** Facet of a node JSON Pointer: the layer under `/facets/<layer>`, else the first segment. */
function facetOfPointer(path: string): string {
  /** Pointer segments after the leading slash. */
  const segments = path.split('/')
  return segments[1] === 'facets' ? String(segments[2]) : String(segments[1])
}

/** True when `name` is a local hook or an ancestor's hook as seen from `address`. */
function resolvesHook(
  context: IRuleContext<unknown>,
  address: IPartAddress,
  local: ReadonlySet<string>,
  name: string
): boolean {
  return local.has(name) || ancestorDeclares(context.index, address, name)
}

/** Name a `$hook` reference reads. */
function hookName(found: ILocatedRef): string {
  return String((found.ref as { readonly $hook: string }).$hook)
}

/** `$hook` references among located references. */
function hookRefs(found: readonly ILocatedRef[]): ILocatedRef[] {
  return found.filter((item) => valueRefKey(item.ref) === '$hook')
}

/** Located references of one subscription: args, condition, chain steps and catch. */
function subscriptionRefs(subscription: IEventSubscription, base: string): ILocatedRef[] {
  /** References found, in document order. */
  const out: ILocatedRef[] = [...argRefs(subscription.args, `${base}/args`)]
  if (subscription.when !== undefined)
    out.push(...conditionLeaves(subscription.when, `${base}/when`))
  ;(Array.isArray(subscription.then) ? subscription.then : []).forEach((step, index) => {
    out.push(...argRefs(step.args, `${base}/then/${index}/args`))
    if (step.when !== undefined)
      out.push(...conditionLeaves(step.when, `${base}/then/${index}/when`))
  })
  for (const { step, suffix } of catchEntries(subscription)) {
    out.push(...argRefs(step.args, `${base}/${suffix}/args`))
    if (step.when !== undefined) out.push(...conditionLeaves(step.when, `${base}/${suffix}/when`))
  }
  return out
}

/**
 * `$hook` references of a node outside its own `hooks` layer: value layers (bindings, conditions,
 * derive args), `when` and subscriptions.
 */
function nodeHookRefs(node: IPartNode): ILocatedRef[] {
  /** References found. */
  const out: ILocatedRef[] = []
  for (const layer of VALUE_LAYERS)
    for (const [key, value] of Object.entries(node.facets?.[layer] ?? {})) {
      /** Pointer of the value. */
      const path = `/facets/${layer}/${pointerToken(key)}`
      out.push(
        ...(isConditionOperator(value) ? conditionLeaves(value, path) : argRefs(value, path))
      )
    }
  if (node.when !== undefined) out.push(...conditionLeaves(node.when, '/when'))
  for (const [key, subscription] of Object.entries(node.facets?.events ?? {}))
    if (isRecord(subscription))
      out.push(...subscriptionRefs(subscription, `/facets/events/${pointerToken(key)}`))
  return hookRefs(out)
}

/**
 * True when an ancestor of `address` (same blueprint) declares hook `name`. Walks the parent chain
 * once, so the cost is the node depth, like resolving a lexical name.
 */
function ancestorDeclares(index: IAddressIndex, address: IPartAddress, name: string): boolean {
  /** Address of the ancestor under check. */
  let current = index.get(address)?.parent
  while (current !== undefined) {
    /** Indexed ancestor. */
    const entry = index.get(current)
    if (entry === undefined) return false
    if (hookUses(entry.node).some((use) => use.as === name)) return true
    current = entry.parent
  }
  return false
}

/** A hooks item may not carry `when` (conditional hooks live on a child node with `when`). */
function checkLayerWhen(context: IRuleContext<unknown>): void {
  hookUses(target(context).node).forEach((use, index) => {
    if (Object.hasOwn(use, 'when'))
      report(context, 'hooks', `/hooks/${index}/when`, 'hook.layer-when')
  })
}

/** Hook names follow the grammar and are unique inside the node. */
function checkNameUnique(context: IRuleContext<unknown>): void {
  /** Names seen so far. */
  const seen = new Set<string>()
  hookUses(target(context).node).forEach((use, index) => {
    if (!isHookName(use.as) || seen.has(use.as))
      report(context, 'hooks', `/hooks/${index}/as`, 'hook.name-unique')
    seen.add(use.as)
  })
}

/** References of a hook item's args with their pointers. */
function useRefs(use: IHookUse, index: number): ILocatedRef[] {
  return hookRefs(argRefs(use.args, `/hooks/${index}/args`))
}

/** A hook item reads only hooks of this node declared before it. */
function checkRefOrder(context: IRuleContext<unknown>): void {
  /** Hook items of the node. */
  const uses = hookUses(target(context).node)
  /** Position of each local name. */
  const position = new Map<string, number>()
  uses.forEach((use, index) => {
    if (!position.has(use.as)) position.set(use.as, index)
  })
  uses.forEach((use, index) => {
    for (const found of useRefs(use, index)) {
      /** Position of the referenced local hook. */
      const at = position.get(hookName(found))
      if (at !== undefined && at >= index) report(context, 'hooks', found.path, 'hook.ref-order')
    }
  })
}

/** Every `$hook` names a hook of this node (earlier, for hook args) or of an ancestor. */
function checkRefScope(context: IRuleContext<unknown>): void {
  /** Node under check and its address. */
  const { node, address } = target(context)
  /** Hook items of the node. */
  const uses = hookUses(node)
  /** Local names. */
  const local = new Set(uses.map((use) => use.as))
  /** Every `$hook` reference of the node: hook args first, then the other positions. */
  const found = [...uses.flatMap((use, index) => useRefs(use, index)), ...nodeHookRefs(node)]
  for (const item of found)
    if (!resolvesHook(context, address, local, hookName(item)))
      report(context, facetOfPointer(item.path), item.path, 'hook.ref-scope')
}

/** Hook event subscriptions name a hook of this node and an event it declares. */
function checkEventUnknown(context: IRuleContext<unknown>): void {
  /** Node under check. */
  const { node } = target(context)
  /** Hook items by name. */
  const byName = new Map(hookUses(node).map((use) => [use.as, use]))
  for (const entry of eventEntries(node.facets?.events)) {
    /** Hook event of the subscription. */
    const hookEvent = parseHookEvent(entry.name)
    if (hookEvent === undefined) continue
    /** Hook item the event names. */
    const use = byName.get(hookEvent.as)
    /** Descriptor of the hook. */
    const descriptor = use === undefined ? undefined : context.catalog.get(use.use)
    if (
      use === undefined ||
      (descriptor?.kind === 'hook' && descriptor.events?.[hookEvent.event] === undefined)
    )
      report(context, 'events', entry.key, 'hook.event-unknown')
  }
}

/** Element-target arguments name a node of the blueprint. */
function checkTargetNode(context: IRuleContext<unknown>): void {
  hookUses(target(context).node).forEach((use, index) => {
    for (const { field, list } of hookElementSchemas(context.catalog.get(use.use))) {
      /** Authored target: one target or a list of targets. */
      const value = use.args?.[field]
      /** Pointer of the field. */
      const pointer = `/hooks/${index}/args/${pointerToken(field)}`
      if (!Array.isArray(value)) checkTargetEntry(context, value, pointer)
      else if (!list) report(context, 'hooks', pointer, HOOK_TARGET_LIST_MESSAGE)
      else value.forEach((entry, at) => checkTargetEntry(context, entry, `${pointer}/${at}`))
    }
  })
}

/** Reports one string target that is neither a global target nor a node of the blueprint. */
function checkTargetEntry(context: IRuleContext<unknown>, value: unknown, pointer: string): void {
  if (
    typeof value === 'string' &&
    !isHookElementGlobal(value) &&
    context.index.get(value) === undefined
  )
    report(context, 'hooks', pointer, 'hook.target-node')
}

/** Each `use` names a hook descriptor in the catalog. */
function checkUnknown(context: IRuleContext<unknown>): void {
  hookUses(target(context).node).forEach((use, index) => {
    if (context.catalog.get(use.use)?.kind !== 'hook')
      report(context, 'hooks', `/hooks/${index}/use`, HOOK_UNKNOWN_RULE)
  })
}

/** True when an effect descriptor submits: a write command, an http-api write or a confirm dialog. */
function submits(handler: unknown, descriptor: IDescriptor | undefined): boolean {
  if (handler === PlatformEffect.confirm) return true
  /** Command meta of the handler. */
  const command = descriptor?.meta?.[COMMAND_META_KEY]
  if (isRecord(command) && command.kind === 'write') return true
  return descriptor?.kind === 'effect' && descriptor.meta?.[HTTP_META_KEY] !== undefined
}

/** Submitting chains without an explicit `concurrency` get a warning suggesting `exhaust`. */
function checkConcurrencyMissing(context: IRuleContext<unknown>): void {
  for (const entry of eventEntries(target(context).node.facets?.events)) {
    /** Subscription under check. */
    const subscription = entry.subscription
    if (subscription.concurrency !== undefined) continue
    /** Steps of the chain. */
    const steps: unknown[] = [subscription, ...(subscription.then ?? [])]
    steps.push(...catchSteps(subscription))
    if (
      steps.some(
        (step) => isRecord(step) && submits(step.handler, context.catalog.get(String(step.handler)))
      )
    )
      report(context, 'events', entry.key, 'subscription.concurrency-missing')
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

/** Hook and concurrency rules; eight rules in total. */
export const hookRules = [
  partRule('hook.layer-when', checkLayerWhen),
  partRule('hook.name-unique', checkNameUnique),
  partRule('hook.ref-order', checkRefOrder),
  partRule('hook.ref-scope', checkRefScope),
  partRule('hook.event-unknown', checkEventUnknown),
  partRule('hook.target-node', checkTargetNode),
  partRule(HOOK_UNKNOWN_RULE, checkUnknown),
  partRule('subscription.concurrency-missing', checkConcurrencyMissing, 'warning')
]
