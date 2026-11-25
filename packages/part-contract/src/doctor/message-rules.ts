/**
 * Built-in rule checking `$t` message references across a blueprint: validates message name syntax,
 * namespace registration in the catalog, and key membership in the namespace's default locale.
 */
import { pointerToken, valueRefKey } from '../binding.ts'
import { catchEntries, eventEntries } from '../event-key.ts'
import { hookUses } from '../hooks.ts'
import { isMessageName, MessageRule, messagesIdNamespace, splitMessageName } from '../i18n.ts'
import { isRecord } from '../record.ts'
import { defineRule, type IRuleContext, type IRuleDefinition } from '../rules.ts'
import type { ICatalogView, IPartNode } from '../types.ts'

/** Both built-in phases. */
const BOTH = ['authored', 'resolved'] as const

/** Value facet layers walked for `$t` references; fixed size five. */
const VALUE_LAYERS = ['props', 'attrs', 'aria', 'data', 'style'] as const

/** Builds a `namespace -> key set` lookup table from all `messages` descriptors in `catalog`. */
function messageKeyIndex(catalog: ICatalogView): ReadonlyMap<string, ReadonlySet<string>> {
  /** Indexed namespaces and their default-locale key sets. */
  const index = new Map<string, ReadonlySet<string>>()
  for (const descriptor of catalog.all()) {
    if (descriptor.kind !== 'messages') continue
    /** Namespace extracted from `messages.<namespace>@1`. */
    const namespace = messagesIdNamespace(descriptor.id)
    if (namespace === undefined) continue
    index.set(namespace, new Set(descriptor.keys ?? []))
  }
  return index
}

/** Validates one `$t` message name against the catalog index and reports any problem. */
function checkMessageName(
  context: IRuleContext<unknown>,
  namespaces: ReadonlyMap<string, ReadonlySet<string>>,
  address: string,
  facet: string,
  path: string,
  name: string
): void {
  if (!isMessageName(name)) {
    context.report({
      address,
      facet,
      path,
      code: MessageRule.unknown,
      messageKey: 'message.unknown.syntax'
    })
    return
  }
  /** Namespace and key components. */
  const { namespace, key } = splitMessageName(name)
  /** Keys registered for the namespace. */
  const keys = namespaces.get(namespace)
  if (keys === undefined) {
    context.report({
      address,
      facet,
      path,
      code: MessageRule.unknown,
      messageKey: 'message.unknown.namespace'
    })
    return
  }
  if (!keys.has(key)) {
    context.report({
      address,
      facet,
      path,
      code: MessageRule.unknown,
      messageKey: 'message.unknown.key'
    })
  }
}

/**
 * Walks any blueprint value linearly, checking every `$t` reference (and recursing into its `args`
 * and nested structures). Each value is visited once.
 */
function walkValue(
  context: IRuleContext<unknown>,
  namespaces: ReadonlyMap<string, ReadonlySet<string>>,
  address: string,
  facet: string,
  path: string,
  value: unknown
): void {
  if (Array.isArray(value)) {
    for (let i = 0; i < value.length; i += 1)
      walkValue(context, namespaces, address, facet, `${path}/${i}`, value[i])
    return
  }
  if (!isRecord(value)) return
  if (valueRefKey(value) === '$t') {
    checkMessageName(context, namespaces, address, facet, path, String(value.$t))
    if (value.args !== undefined)
      walkValue(context, namespaces, address, facet, `${path}/args`, value.args)
    return
  }
  for (const [key, child] of Object.entries(value))
    walkValue(context, namespaces, address, facet, `${path}/${pointerToken(key)}`, child)
}

/** Walks all value-bearing sections of one node for `$t` references. */
function walkNode(
  context: IRuleContext<unknown>,
  namespaces: ReadonlyMap<string, ReadonlySet<string>>,
  address: string,
  node: IPartNode
): void {
  if (node.when !== undefined) walkValue(context, namespaces, address, 'when', '/when', node.when)
  // Bounded by VALUE_LAYERS (five facet names).
  for (const layer of VALUE_LAYERS) {
    /** Layer record on this node. */
    const record = node.facets?.[layer]
    if (record === undefined) continue
    for (const [key, value] of Object.entries(record))
      walkValue(context, namespaces, address, layer, `/facets/${layer}/${pointerToken(key)}`, value)
  }
  /** Hook uses on this node. */
  const hooks = hookUses(node)
  for (let i = 0; i < hooks.length; i += 1) {
    /** Current hook use. */
    const hook = hooks[i]
    if (hook?.args !== undefined)
      walkValue(context, namespaces, address, 'hooks', `/hooks/${i}/args`, hook.args)
  }
  for (const entry of eventEntries(node.facets?.events)) {
    /** JSON Pointer prefix for this event subscription. */
    const base = `/facets/events/${pointerToken(entry.key)}`
    /** Normalized subscription. */
    const sub = entry.subscription
    if (sub.args !== undefined)
      walkValue(context, namespaces, address, 'events', `${base}/args`, sub.args)
    if (sub.when !== undefined)
      walkValue(context, namespaces, address, 'events', `${base}/when`, sub.when)
    /** Ordered `then` steps. */
    const thenSteps = Array.isArray(sub.then) ? sub.then : []
    for (let i = 0; i < thenSteps.length; i += 1) {
      /** Current `then` step. */
      const step = thenSteps[i]
      if (step?.args !== undefined)
        walkValue(context, namespaces, address, 'events', `${base}/then/${i}/args`, step.args)
      if (step?.when !== undefined)
        walkValue(context, namespaces, address, 'events', `${base}/then/${i}/when`, step.when)
    }
    for (const { step, suffix } of catchEntries(sub)) {
      if (step.args !== undefined)
        walkValue(context, namespaces, address, 'events', `${base}/${suffix}/args`, step.args)
      if (step.when !== undefined)
        walkValue(context, namespaces, address, 'events', `${base}/${suffix}/when`, step.when)
    }
  }
  if (node.state?.initial !== undefined)
    walkValue(context, namespaces, address, 'state', '/state/initial', node.state.initial)
  if (node.form?.args !== undefined)
    walkValue(context, namespaces, address, 'form', '/form/args', node.form.args)
  if (node.form?.initial !== undefined)
    walkValue(context, namespaces, address, 'form', '/form/initial', node.form.initial)
  if (node.boundary?.fallback?.props !== undefined)
    walkValue(
      context,
      namespaces,
      address,
      'boundary',
      '/boundary/fallback/props',
      node.boundary.fallback.props
    )
  if (node.boundary?.resetOn !== undefined)
    walkValue(context, namespaces, address, 'boundary', '/boundary/resetOn', node.boundary.resetOn)
  if (node.template?.items !== undefined)
    walkValue(context, namespaces, address, 'template', '/template/items', node.template.items)
}

/** Checks every `$t` reference in the blueprint's title and all nodes. */
function checkUnknownMessages(context: IRuleContext<unknown>): void {
  /** Indexed message namespaces and their default-locale keys. */
  const namespaces = messageKeyIndex(context.catalog)
  /** Root node address for blueprint-level issues. */
  const root = context.index.entries().next().value?.address as string
  if (context.index.blueprint.title !== undefined)
    walkValue(context, namespaces, root, 'title', '/title', context.index.blueprint.title)
  for (const entry of context.index.entries())
    walkNode(context, namespaces, entry.address, entry.node)
}

/** Built-in message rules. */
export const messageRules: readonly IRuleDefinition<unknown>[] = [
  defineRule({
    id: MessageRule.unknown,
    scope: 'blueprint',
    phase: BOTH,
    severity: 'error',
    check: checkUnknownMessages
  })
]
