/**
 * Per-node reference extraction shared by `collectDefinitions` and `collectStores`, and the located
 * walk that reports each reference with its blueprint, node address and JSON Pointer.
 */
import { createAddressIndex } from '../address.ts'
import {
  argRefs,
  conditionLeaves,
  isConditionOperator,
  pointerToken,
  valueRefKey
} from '../binding.ts'
import { isResourceBinding } from '../data.ts'
import { eventSourceOf } from '../doctor/event-sources.ts'
import { catchEntries, eventEntries, modifierId } from '../event-key.ts'
import { hookUses } from '../hooks.ts'
import type { IMotionFacet, IMotionStateSpec } from '../motion.ts'
import type {
  IBlueprint,
  ICatalogView,
  IDescriptor,
  IEventSubscription,
  IPartAddress,
  IPartNode
} from '../types.ts'
import { ASSET_LAYERS, parseAssetRef } from './assets.ts'

/** Kinds of located references; `state` comes from state bindings, `asset` from asset values. */
export const ReferenceKind = {
  tag: 'tag',
  handler: 'handler',
  modifier: 'modifier',
  eventSource: 'eventSource',
  resource: 'resource',
  derive: 'derive',
  motionPreset: 'motionPreset',
  state: 'state',
  asset: 'asset',
  /** A hook item's `use` id. */
  hook: 'hook',
  /** A localized message reference (`$t`). */
  message: 'message'
} as const

/** One reference kind. */
export type ReferenceKind = keyof typeof ReferenceKind

/**
 * One located reference: the referenced id (a namespace for `state`, a hash for `asset`), its kind,
 * the blueprint id, the node address and the JSON Pointer inside the node. `statePath` is the full
 * state path of `state` references.
 */
export type IDefinitionReference = {
  readonly id: string
  readonly kind: ReferenceKind
  readonly blueprint: string
  readonly address: IPartAddress
  readonly path: string
  readonly statePath?: string
}

/** Receiver of the references one node yields, in document order inside the node. */
export type IReferenceSink = {
  add(kind: ReferenceKind, id: string, path: string, statePath?: string): void
}

/** Facet layers whose top-level values may bind definitions or state; fixed size five. */
const VALUE_LAYERS = ['props', 'attrs', 'aria', 'data', 'style'] as const

/** Asset layers as a set. */
const ASSET_LAYER_SET: ReadonlySet<string> = new Set(ASSET_LAYERS)

/** First `.`-separated segment of a state path. */
function namespaceOf(path: string): string {
  /** Position of the first separator. */
  const dot = path.indexOf('.')
  return dot < 0 ? path : path.slice(0, dot)
}

/**
 * Reports one value reference (`$state`, `$derive`, `$resource`, `$t`); other kinds are not
 * references.
 */
function addValueRef(sink: IReferenceSink, value: unknown, path: string): void {
  /** Kind key of the reference. */
  const key = valueRefKey(value)
  /** Record view of the value. */
  const record = value as Record<string, unknown>
  if (key === '$state')
    sink.add('state', namespaceOf(String(record.$state)), path, String(record.$state))
  else if (key === '$derive') sink.add('derive', String(record.$derive), path)
  else if (key === '$resource') sink.add('resource', String(record.$resource), path)
  else if (key === '$t') sink.add('message', String(record.$t), path)
}

/**
 * Reports a binding value: resource binding with state parameters, derive, message or state
 * binding.
 */
function addBinding(sink: IReferenceSink, value: unknown, path: string): void {
  if (isResourceBinding(value)) {
    sink.add('resource', value.$resource, path)
    for (const [name, param] of Object.entries(value.params ?? {}))
      if (valueRefKey(param) === '$state')
        addValueRef(sink, param, `${path}/params/${pointerToken(name)}`)
    return
  }
  if (typeof value !== 'object' || value === null) return
  /** Record view of the value. */
  const record = value as Record<string, unknown>
  if (typeof record.$derive === 'string') {
    sink.add('derive', record.$derive, path)
    addArgs(sink, record.args, `${path}/args`)
  } else if (typeof record.$t === 'string') {
    sink.add('message', record.$t, path)
    addArgs(sink, record.args, `${path}/args`)
  } else if (typeof record.$state === 'string')
    sink.add('state', namespaceOf(record.$state), path, record.$state)
}

/** Reports the leaves of a condition under `path`. */
function addCondition(sink: IReferenceSink, condition: unknown, path: string): void {
  for (const leaf of conditionLeaves(condition, path)) {
    addValueRef(sink, leaf.ref, leaf.path)
    /** Kind key of the leaf reference. */
    const key = valueRefKey(leaf.ref)
    if (key === '$derive' || key === '$t')
      addArgs(sink, (leaf.ref as { readonly args?: unknown }).args, `${leaf.path}/args`)
  }
}

/** Reports the references inside an argument value under `path`. */
function addArgs(sink: IReferenceSink, args: unknown, path: string): void {
  for (const found of argRefs(args, path)) addValueRef(sink, found.ref, found.path)
}

/** Reports the top-level values of the value layers: bindings, conditions and asset references. */
function addLayers(sink: IReferenceSink, node: IPartNode): void {
  for (const layer of VALUE_LAYERS)
    for (const [key, value] of Object.entries(node.facets?.[layer] ?? {})) {
      /** Pointer of the value. */
      const path = `/facets/${layer}/${pointerToken(key)}`
      if (isConditionOperator(value)) addCondition(sink, value, path)
      else addBinding(sink, value, path)
      /** Hash of an asset reference value. */
      const hash =
        typeof value === 'string' && ASSET_LAYER_SET.has(layer) ? parseAssetRef(value) : undefined
      if (hash !== undefined) sink.add('asset', hash, path)
    }
}

/** Reports motion presets and the `state` trigger binding; the trigger set has six members. */
function addMotion(sink: IReferenceSink, motion: IMotionFacet | undefined): void {
  for (const [trigger, spec] of Object.entries(motion ?? {}) as [
    string,
    IMotionStateSpec | undefined
  ][]) {
    /** Pointer of the trigger spec. */
    const base = `/facets/motion/${pointerToken(trigger)}`
    if (spec?.preset !== undefined) sink.add('motionPreset', spec.preset, `${base}/preset`)
    if (spec?.bind !== undefined) addBinding(sink, spec.bind, `${base}/bind`)
    for (const [name, value] of Object.entries(spec?.values ?? {}))
      if (value.preset !== undefined)
        sink.add('motionPreset', value.preset, `${base}/values/${pointerToken(name)}/preset`)
  }
}

/**
 * Reports every subscription: handler, event source, modifiers (key shorthand at the key path,
 * explicit ones at their index), args, condition, chain steps and version source. With
 * `descriptor`, an event the part declares is not an event-source reference.
 */
function addEvents(
  sink: IReferenceSink,
  node: IPartNode,
  descriptor: IDescriptor | undefined,
  catalog: ICatalogView
): void {
  for (const entry of eventEntries(node.facets?.events)) {
    /** Pointer of the subscription. */
    const base = `/facets/events/${pointerToken(entry.key)}`
    /** Subscription as authored and normalized. */
    const authored = node.facets?.events?.[entry.key]
    const subscription = entry.subscription
    sink.add('handler', subscription.handler, `${base}/handler`)
    /** Event source of the event, unless the part declares it or the listener is native. */
    const source =
      subscription.native === true || descriptor?.events?.[entry.name] !== undefined
        ? undefined
        : eventSourceOf(catalog, entry.name)
    if (source !== undefined) sink.add('eventSource', source.id, base)
    /** Number of modifiers written in the key; they precede the explicit ones. */
    const fromKey = (subscription.modifiers?.length ?? 0) - (authored?.modifiers?.length ?? 0)
    ;(subscription.modifiers ?? []).forEach((ref, index) => {
      sink.add(
        'modifier',
        modifierId(ref),
        index < fromKey ? base : `${base}/modifiers/${index - fromKey}`
      )
    })
    addSubscriptionExtras(sink, subscription, base)
  }
}

/** Reports args, condition, chain steps and version source of one subscription. */
function addSubscriptionExtras(
  sink: IReferenceSink,
  subscription: IEventSubscription,
  base: string
): void {
  if (subscription.args !== undefined) addArgs(sink, subscription.args, `${base}/args`)
  if (subscription.when !== undefined) addCondition(sink, subscription.when, `${base}/when`)
  ;(Array.isArray(subscription.then) ? subscription.then : []).forEach((step, index) => {
    addStep(sink, step, `${base}/then/${index}`)
  })
  for (const { step, suffix } of catchEntries(subscription))
    addStep(sink, step, `${base}/${suffix}`)
  if (subscription.version !== undefined) addValueRef(sink, subscription.version, `${base}/version`)
}

/** Reports one chain step: its handler, condition and args. */
function addStep(sink: IReferenceSink, step: unknown, base: string): void {
  if (typeof step !== 'object' || step === null) return
  /** Record view of the step. */
  const record = step as Record<string, unknown>
  if (typeof record.handler === 'string') sink.add('handler', record.handler, `${base}/handler`)
  if (record.when !== undefined) addCondition(sink, record.when, `${base}/when`)
  if (record.args !== undefined) addArgs(sink, record.args, `${base}/args`)
}

/** Reports the form binding: effect, initial and version sources, and args. */
function addForm(sink: IReferenceSink, node: IPartNode): void {
  /** Form binding of the node. */
  const form = node.form
  if (form === undefined) return
  sink.add('handler', form.effect, '/form/effect')
  if (form.initial !== undefined) addValueRef(sink, form.initial, '/form/initial')
  if (form.version !== undefined) addValueRef(sink, form.version, '/form/version')
  if (form.args !== undefined) addArgs(sink, form.args, '/form/args')
}

/** Reports each hook item's `use` id and the value references inside its arguments. */
function addHooks(sink: IReferenceSink, node: IPartNode): void {
  hookUses(node).forEach((use, index) => {
    sink.add('hook', use.use, `/hooks/${index}/use`)
    if (use.args !== undefined) addArgs(sink, use.args, `/hooks/${index}/args`)
  })
}

/**
 * Reports every reference written on one node, in a fixed order: tag, `when`, hooks, value layers,
 * motion, events, form, template items. Fragment usages are tag references; `$fragment` markers and
 * fragment bodies are not read. Linear in the node's own size.
 */
export function nodeReferences(
  sink: IReferenceSink,
  node: IPartNode,
  descriptor: IDescriptor | undefined,
  catalog: ICatalogView
): void {
  sink.add('tag', node.tag, '')
  if (node.when !== undefined) addCondition(sink, node.when, '/when')
  addHooks(sink, node)
  addLayers(sink, node)
  addMotion(sink, node.facets?.motion)
  addEvents(sink, node, descriptor, catalog)
  addForm(sink, node)
  if (node.template !== undefined) addBinding(sink, node.template.items, '/template/items')
}

/** Located references of one blueprint walk, deduplicated per node and position. */
class LocatedSink implements IReferenceSink {
  /** Collected references in document order. */
  readonly found: IDefinitionReference[] = []
  /** Keys `kind id path` already reported for the current node. */
  readonly #seen = new Set<string>()
  /** Blueprint and node address of the current node. */
  #blueprint = ''
  #address = ''

  /** Moves to the next node; per-node deduplication restarts. */
  enter(blueprint: string, address: IPartAddress): void {
    this.#blueprint = blueprint
    this.#address = address
    this.#seen.clear()
  }

  /** Records one reference unless the same one was already reported at the same position. */
  add(kind: ReferenceKind, id: string, path: string, statePath?: string): void {
    /** Deduplication key. */
    const key = `${kind}\u0000${id}\u0000${path}`
    if (this.#seen.has(key)) return
    this.#seen.add(key)
    this.found.push(
      statePath === undefined
        ? { id, kind, blueprint: this.#blueprint, address: this.#address, path }
        : { id, kind, blueprint: this.#blueprint, address: this.#address, path, statePath }
    )
  }
}

/** True for a `{ $slot }` placeholder inside a wrapped fragment body. */
function isSlotPlaceholder(value: unknown): boolean {
  return (
    typeof value === 'object' &&
    value !== null &&
    typeof (value as { $slot?: unknown }).$slot === 'string'
  )
}

/**
 * Copy of a node tree without `{ $slot }` placeholders, so a fragment body wrapped as a blueprint
 * can be indexed; nodes without placeholders keep their identity. Recursion depth is tree depth.
 */
function withoutSlots(node: IPartNode): IPartNode {
  /** Copy carrying the cleaned pieces. */
  const copy: Record<string, unknown> = { ...node }
  if (node.children !== undefined) copy.children = cleanList(node.children)
  if (node.template !== undefined)
    copy.template = { ...node.template, node: withoutSlots(node.template.node) }
  if (node.facets?.slots !== undefined) {
    /** Slot members without placeholders. */
    const slots: Record<string, readonly IPartNode[]> = {}
    for (const [name, members] of Object.entries(node.facets.slots))
      slots[name] = cleanList(members)
    copy.facets = { ...node.facets, slots }
  }
  return copy as IPartNode
}

/** A node list without placeholders, each member cleaned. */
function cleanList(nodes: readonly IPartNode[]): IPartNode[] {
  /** Cleaned members. */
  const out: IPartNode[] = []
  for (const node of nodes) if (!isSlotPlaceholder(node)) out.push(withoutSlots(node))
  return out
}

/**
 * Every reference of the blueprints with its location, in document order (the depth-first preorder
 * of `createAddressIndex`). Each node is visited once and looked up once in the catalog.
 */
export function locatedReferences(
  blueprints: readonly IBlueprint[],
  catalog: ICatalogView
): readonly IDefinitionReference[] {
  /** Sink receiving every node's references. */
  const sink = new LocatedSink()
  for (const blueprint of blueprints) {
    /** Index of the blueprint, with fragment slot placeholders removed. */
    const index = createAddressIndex({ ...blueprint, root: withoutSlots(blueprint.root) })
    for (const entry of index.entries()) {
      sink.enter(blueprint.id, entry.address)
      nodeReferences(sink, entry.node, catalog.get(entry.node.tag), catalog)
    }
  }
  return sink.found
}
