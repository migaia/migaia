/**
 * Hook contract: hook descriptor fields, the node `hooks` layer, hook event names, subscription
 * concurrency and the code-generation call plan. Runtime-neutral data and pure functions only; the
 * host evaluates arguments and the React renderer calls the hooks.
 */
import { argRefs, valueRefKey } from './binding.ts'
import { catchSteps, eventEntries } from './event-key.ts'
import { PlatformEffect } from './platform-effects.ts'
import { isRecord } from './record.ts'
import type { IArgValue } from './binding.ts'
import type { ICatalogView, IDescriptor, IPartNode } from './types.ts'

/**
 * Descriptive hook categories. Hosts and renderers never read them; they feed descriptions, studio
 * grouping, `partom doctor` and `planHookCalls`. Fixed eight values; an omitted type is `custom`.
 */
export const HookType = {
  lifecycle: 'lifecycle',
  events: 'events',
  environment: 'environment',
  status: 'status',
  compute: 'compute',
  effect: 'effect',
  resource: 'resource',
  custom: 'custom'
} as const

/** One hook type. */
export type HookType = keyof typeof HookType

/**
 * Concurrency of one subscription run record (node instance × event): `parallel` runs every
 * trigger, `exhaust` drops triggers while a run is active, `restart` aborts the active run, `queue`
 * runs triggers one after another. Fixed four values; omitted means `parallel`.
 */
export const SubscriptionConcurrency = {
  parallel: 'parallel',
  exhaust: 'exhaust',
  restart: 'restart',
  queue: 'queue'
} as const

/** One concurrency mode. */
export type SubscriptionConcurrency = keyof typeof SubscriptionConcurrency

/** Prefix of hook event names: a subscription to `hook:<as>.<event>` listens to a node's hook. */
export const HOOK_EVENT_PREFIX = 'hook:'

/**
 * Event a hook emits when its effect is cleaned up (`hook:<as>.cleanup`; `react.effect@1` and the
 * other effect-class hooks). Stable contract name: the host runs a `cleanup` chain even while the
 * node is being deactivated by a false `when`, because it releases what the hook's `run` chain set
 * up.
 */
export const HOOK_CLEANUP_EVENT = 'cleanup'

/** Maximum number of triggers waiting in one `queue` run record; more are dropped and reported. */
export const SUBSCRIPTION_QUEUE_LIMIT = 100

/** Grammar of a hook item's `as` name, unique inside its node (`hook.name-unique`). */
export const HOOK_NAME_PATTERN = '^[a-z][a-zA-Z0-9]*$'

/**
 * Rule id of a hook item whose `use` names no hook in the catalog. The authored check reports it; a
 * renderer that finds the definition missing at run time (its provider withdrawn) fails the node
 * with an issue of this rule instead of a separate error code.
 */
export const HOOK_UNKNOWN_RULE = 'hook.unknown'

/**
 * JSON Schema `format` marking a hook argument as an element target. The value is omitted (the
 * hook's own node), a node address or a `HookElementGlobal` value; a field declared with
 * `HOOK_ELEMENTS_SCHEMA` also takes an array of those (several targets, as for `useClickAway`).
 */
export const HOOK_ELEMENT_FORMAT = 'element'

/**
 * Element targets that are not nodes: the document and the window, for hooks that listen globally
 * (key presses, event listeners, the mouse). The `$` keeps them apart from node addresses, whose
 * alphabet has no `$`.
 */
export const HookElementGlobal = {
  document: '$document',
  window: '$window'
} as const

/** One global element target value. */
export type HookElementGlobal = (typeof HookElementGlobal)[keyof typeof HookElementGlobal]

/**
 * Argument schema of a single element target: one node address, `$document` or `$window`. Hooks
 * that take one element (`useSize`, `useHover`) declare their target field with it.
 */
export const HOOK_ELEMENT_SCHEMA = { type: 'string', format: HOOK_ELEMENT_FORMAT } as const

/**
 * Argument schema of an element target list: one target string or an array of them. Only hooks that
 * accept several elements (`useClickAway`, `useInViewport`) declare their field with it.
 */
export const HOOK_ELEMENTS_SCHEMA = {
  type: ['string', 'array'],
  items: { type: 'string' },
  format: HOOK_ELEMENT_FORMAT
} as const

/**
 * Message key of the `hook.target-node` issue raised when an array reaches an element field
 * declared with `HOOK_ELEMENT_SCHEMA` (single target); studio and doctor output show it.
 */
export const HOOK_TARGET_LIST_MESSAGE = 'hook.target-list'

/**
 * Ids of the built-in React hook package `react.*@1` (part-plugin-react registers the definitions;
 * contract rules and the call plan need the ids). Fourteen entries, one per React hook the node
 * `hooks` layer exposes.
 */
export const ReactHook = {
  state: 'react.state@1',
  memo: 'react.memo@1',
  callback: 'react.callback@1',
  actionState: 'react.actionState@1',
  deferred: 'react.deferred@1',
  effect: 'react.effect@1',
  layoutEffect: 'react.layoutEffect@1',
  insertionEffect: 'react.insertionEffect@1',
  id: 'react.id@1',
  ref: 'react.ref@1',
  imperativeHandle: 'react.imperativeHandle@1',
  optimistic: 'react.optimistic@1',
  transition: 'react.transition@1',
  formStatus: 'react.formStatus@1'
} as const

/** One built-in React hook key. */
export type ReactHook = keyof typeof ReactHook

/**
 * JSON Schema `format` of a part prop or hook argument that takes a handle key (`react.ref@1`,
 * `react.callback@1` results). The React renderer swaps the key for the object in its handle table;
 * this is the only way a ref or callback leaves the table.
 */
export const HOOK_HANDLE_FORMAT = 'handle'

/** True for a global element target value (`$document`, `$window`). */
export function isHookElementGlobal(value: unknown): value is HookElementGlobal {
  return value === HookElementGlobal.document || value === HookElementGlobal.window
}

/** True when an element field schema accepts a list of targets (its `type` includes `array`). */
export function acceptsElementList(schema: unknown): boolean {
  if (!isRecord(schema)) return false
  return schema.type === 'array' || (Array.isArray(schema.type) && schema.type.includes('array'))
}

/** Compiled hook name grammar. */
const HOOK_NAME = new RegExp(HOOK_NAME_PATTERN, 'u')

/**
 * One item of a node's ordered `hooks` layer: the local name, the hook id and the arguments
 * (literals and value references, including `$hook` of earlier items). No `when` field.
 */
export type IHookUse = {
  readonly as: string
  readonly use: string
  readonly args?: Readonly<Record<string, IArgValue>>
}

/** True for a valid hook item name. */
export function isHookName(name: unknown): name is string {
  return typeof name === 'string' && HOOK_NAME.test(name)
}

/** Subscription event name of a hook event: `hook:<as>.<event>`. */
export function hookEventName(as: string, event: string): string {
  return `${HOOK_EVENT_PREFIX}${as}.${event}`
}

/** Parses `hook:<as>.<event>`; undefined for other event names. */
export function parseHookEvent(
  name: string
): { readonly as: string; readonly event: string } | undefined {
  if (!name.startsWith(HOOK_EVENT_PREFIX)) return undefined
  /** Text after the prefix. */
  const rest = name.slice(HOOK_EVENT_PREFIX.length)
  /** Position of the separator between name and event. */
  const dot = rest.indexOf('.')
  if (dot <= 0 || dot === rest.length - 1) return undefined
  return { as: rest.slice(0, dot), event: rest.slice(dot + 1) }
}

/** Hook items of a node; an absent or malformed layer reads as empty. */
export function hookUses(node: IPartNode): readonly IHookUse[] {
  return Array.isArray(node.hooks) ? node.hooks : []
}

/**
 * Element fields of a hook descriptor with whether each accepts a target list, in declaration
 * order; renderers and rules follow the declared schema with it.
 */
export function hookElementSchemas(
  descriptor: IDescriptor | undefined
): readonly { readonly field: string; readonly list: boolean }[] {
  /** Declared properties. */
  const properties = isRecord(descriptor?.args?.properties) ? descriptor.args.properties : {}
  /** Element fields in declaration order. */
  const fields: { readonly field: string; readonly list: boolean }[] = []
  for (const [field, schema] of Object.entries(properties))
    if (isRecord(schema) && schema.format === HOOK_ELEMENT_FORMAT)
      fields.push({ field, list: acceptsElementList(schema) })
  return fields
}

/** Names of a hook descriptor's top-level `args` properties marked `format: 'element'`. */
export function hookElementFields(descriptor: IDescriptor | undefined): readonly string[] {
  /** Declared properties. */
  const properties = isRecord(descriptor?.args?.properties) ? descriptor.args.properties : {}
  /** Element fields in declaration order. */
  const fields: string[] = []
  for (const [name, schema] of Object.entries(properties))
    if (isRecord(schema) && schema.format === HOOK_ELEMENT_FORMAT) fields.push(name)
  return fields
}

/** Names of the `$hook` references inside a hook item's arguments, in order of appearance. */
export function hookArgNames(use: IHookUse): readonly string[] {
  /** Referenced names. */
  const names: string[] = []
  for (const found of argRefs(use.args, ''))
    if (valueRefKey(found.ref) === '$hook')
      names.push(String((found.ref as { readonly $hook: string }).$hook))
  return names
}

/** One entry of a node's hook call plan; the code generator emits one `useX(...)` per entry. */
export type IHookCallPlan = {
  /** Variable name of the call result: the item's `as`. */
  readonly variable: string
  /** Hook id with its descriptive type and whether the result is async. */
  readonly hook: { readonly id: string; readonly type: HookType; readonly async: boolean }
  /** Arguments as authored; value references stay references for the generator to convert. */
  readonly args?: Readonly<Record<string, IArgValue>>
  /** Subscribed hook events mapped to the generated callback name (`on<As><Event>`). */
  readonly events: Readonly<Record<string, string>>
  /** Action names `part.hook.call@1` calls on this hook, first occurrence order. */
  readonly actions: readonly string[]
  /** Eject form of a built-in `react.*` hook; absent for other hooks. */
  readonly react?: IReactCallPlan
}

/**
 * Eject form of one `react.*` item: the React hook it generates, the names it binds (one name is
 * `const x = useX(...)`, several are a tuple `const [a, b] = useX(...)`, none is a bare call), the
 * `args` fields in React's positional order, and the expression each `$hook` path reads (`''` is
 * the whole value). Effect hooks also name the callbacks of their `run` subscription (the effect
 * body) and `cleanup` subscription (the returned cleanup function).
 */
export type IReactCallPlan = {
  readonly hook: string
  readonly bind: readonly string[]
  readonly args: readonly string[]
  readonly reads: Readonly<Record<string, string>>
  readonly run?: string
  readonly cleanup?: string
}

/** A subscription whose callback body the generator wraps in a transition's `startTransition`. */
export type ITransitionPlan = {
  /** Event key of the subscription. */
  readonly event: string
  /** `as` of the `react.transition@1` hook it names (this node or an ancestor). */
  readonly transition: string
  /** Bound name of that hook's `startTransition` (`start<As>`). */
  readonly start: string
}

/**
 * Eject templates of the 14 `react.*` hooks. In `bind` and `reads`, `{a}` is the item's `as` and
 * `{A}` the same with a capital first letter. Fixed table of 14 entries.
 */
const REACT_EJECT: Readonly<
  Record<
    string,
    {
      readonly hook: string
      readonly bind: readonly string[]
      readonly args: readonly string[]
      readonly reads: Readonly<Record<string, string>>
    }
  >
> = {
  [ReactHook.state]: {
    hook: 'useState',
    bind: ['{a}', 'set{A}'],
    args: ['initial'],
    reads: { '': '{a}' }
  },
  [ReactHook.memo]: {
    hook: 'useMemo',
    bind: ['{a}'],
    args: ['derive', 'deps'],
    reads: { '': '{a}' }
  },
  [ReactHook.callback]: {
    hook: 'useCallback',
    bind: ['{a}'],
    args: ['handler', 'deps'],
    reads: { handle: '{a}' }
  },
  [ReactHook.actionState]: {
    hook: 'useActionState',
    bind: ['{a}State', '{a}Dispatch', '{a}Pending'],
    args: ['action', 'initial', 'permalink'],
    reads: { state: '{a}State', pending: '{a}Pending' }
  },
  [ReactHook.deferred]: {
    hook: 'useDeferredValue',
    bind: ['{a}'],
    args: ['value', 'initial'],
    reads: { value: '{a}', stale: '{a}Stale' }
  },
  [ReactHook.effect]: { hook: 'useEffect', bind: [], args: ['deps'], reads: {} },
  [ReactHook.layoutEffect]: { hook: 'useLayoutEffect', bind: [], args: ['deps'], reads: {} },
  [ReactHook.insertionEffect]: { hook: 'useInsertionEffect', bind: [], args: ['deps'], reads: {} },
  [ReactHook.id]: { hook: 'useId', bind: ['{a}'], args: [], reads: { id: '{a}' } },
  [ReactHook.ref]: { hook: 'useRef', bind: ['{a}'], args: ['initial'], reads: { handle: '{a}' } },
  [ReactHook.imperativeHandle]: {
    hook: 'useImperativeHandle',
    bind: [],
    args: ['ref', 'methods', 'deps'],
    reads: {}
  },
  [ReactHook.optimistic]: {
    hook: 'useOptimistic',
    bind: ['{a}', 'add{A}'],
    args: ['value', 'reducer'],
    reads: { value: '{a}' }
  },
  [ReactHook.transition]: {
    hook: 'useTransition',
    bind: ['{a}Pending', 'start{A}'],
    args: [],
    reads: { pending: '{a}Pending' }
  },
  [ReactHook.formStatus]: {
    hook: 'useFormStatus',
    bind: ['{a}'],
    args: [],
    reads: {
      pending: '{a}.pending',
      data: '{a}.data',
      method: '{a}.method',
      action: '{a}.action'
    }
  }
}

/** Fills `{a}` and `{A}` of an eject template with a hook name. */
function fillName(template: string, as: string): string {
  return template.replaceAll('{a}', as).replaceAll('{A}', capital(as))
}

/** Eject form of a `react.*` item, or undefined for other hooks. */
function reactCallPlan(
  use: IHookUse,
  events: Readonly<Record<string, string>>
): IReactCallPlan | undefined {
  /** Template of the hook. */
  const template = Object.hasOwn(REACT_EJECT, use.use) ? REACT_EJECT[use.use] : undefined
  if (template === undefined) return undefined
  /** Filled reads. */
  const reads: Record<string, string> = {}
  for (const [path, expression] of Object.entries(template.reads))
    reads[path] = fillName(expression, use.as)
  return {
    hook: template.hook,
    bind: template.bind.map((name) => fillName(name, use.as)),
    args: template.args,
    reads,
    ...(events.run === undefined ? {} : { run: events.run }),
    ...(events.cleanup === undefined ? {} : { cleanup: events.cleanup })
  }
}

/**
 * Subscriptions of a node that name a `transition`, in event order: the generator wraps each
 * callback body in the named hook's `startTransition` (bound as `start<As>`). Deterministic and
 * linear in the node's subscriptions.
 */
export function planTransitions(node: IPartNode): readonly ITransitionPlan[] {
  /** Plans in event order. */
  const plans: ITransitionPlan[] = []
  for (const entry of eventEntries(node.facets?.events))
    if (typeof entry.subscription.transition === 'string')
      plans.push({
        event: entry.name,
        transition: entry.subscription.transition,
        start: `start${capital(entry.subscription.transition)}`
      })
  return plans
}

/** Eject plan of a plain `$derive` binding: the same React shape `react.memo@1` ejects to. */
export type IDeriveMemoPlan = {
  /** React hook of the generated call (`useMemo`, taken from the `react.memo@1` template). */
  readonly hook: string
  /** Derive id the memo body calls with the binding's `args`. */
  readonly derive: string
  /**
   * JSON Pointers (under `/args`) of the value references in the binding's `args`, in document
   * order. They are what the derive's evaluation tracks, so they form the dependency array.
   */
  readonly deps: readonly string[]
}

/**
 * Eject plan of a `$derive` binding: `useMemo(() => derive(args), deps)` with the references of
 * `args` as `deps`. Deterministic and linear in the size of `args`.
 */
export function planDeriveMemo(binding: {
  readonly $derive: string
  readonly args?: unknown
}): IDeriveMemoPlan {
  return {
    hook: REACT_EJECT[ReactHook.memo]?.hook as string,
    derive: binding.$derive,
    deps: argRefs(binding.args, '/args').map((located) => located.path)
  }
}

/** Upper-cases the first character of a name. */
function capital(name: string): string {
  return name.slice(0, 1).toUpperCase() + name.slice(1)
}

/** Hook events and called actions of a node, grouped by hook name; one pass over the events. */
function hookUsage(node: IPartNode): {
  readonly events: Map<string, Record<string, string>>
  readonly actions: Map<string, string[]>
} {
  /** Subscribed events per hook name. */
  const events = new Map<string, Record<string, string>>()
  /** Called actions per hook name, with a seen set for first-occurrence order. */
  const actions = new Map<string, string[]>()
  /** `as|action` pairs already listed. */
  const seen = new Set<string>()
  for (const entry of eventEntries(node.facets?.events)) {
    /** Hook event of the subscription, when it is one. */
    const hookEvent = parseHookEvent(entry.name)
    if (hookEvent !== undefined) {
      /** Event map of the hook. */
      const map = events.get(hookEvent.as) ?? {}
      map[hookEvent.event] = `on${capital(hookEvent.as)}${capital(hookEvent.event)}`
      events.set(hookEvent.as, map)
    }
    /** Steps of the chain: handler, `then` steps and `catch`. */
    const steps: unknown[] = [entry.subscription, ...(entry.subscription.then ?? [])]
    steps.push(...catchSteps(entry.subscription))
    for (const step of steps) {
      if (!isRecord(step) || step.handler !== PlatformEffect.hookCall || !isRecord(step.args))
        continue
      /** Literal hook name and action of the call. */
      const { as, action, node: target } = step.args
      if (typeof as !== 'string' || typeof action !== 'string' || target !== undefined) continue
      if (seen.has(`${as}|${action}`)) continue
      seen.add(`${as}|${action}`)
      /** Action list of the hook. */
      const list = actions.get(as) ?? []
      list.push(action)
      actions.set(as, list)
    }
  }
  return { events, actions }
}

/** Plan entry of one hook item. */
function planEntry(
  use: IHookUse,
  catalog: ICatalogView,
  usage: ReturnType<typeof hookUsage>
): IHookCallPlan {
  /** Descriptor of the hook, when the catalog knows it. */
  const descriptor = catalog.get(use.use)
  /** Declared type, defaulting to `custom`. */
  const type =
    typeof descriptor?.type === 'string' && Object.hasOwn(HookType, descriptor.type)
      ? descriptor.type
      : HookType.custom
  /** Subscribed events of the item. */
  const events = usage.events.get(use.as) ?? {}
  /** Eject form of a built-in React hook. */
  const react = reactCallPlan(use, events)
  return {
    variable: use.as,
    hook: { id: use.use, type, async: descriptor?.async === true },
    ...(use.args === undefined ? {} : { args: use.args }),
    events,
    actions: usage.actions.get(use.as) ?? [],
    ...(react === undefined ? {} : { react })
  }
}

/**
 * Ordered hook call plan of one node. Order: the `hooks` array order, except that lifecycle hooks
 * whose arguments read no `$hook` of this node move to the front, keeping their relative order (a
 * hook without such dependencies can run first without breaking `hook.ref-order`). Deterministic:
 * the result depends only on the node and the catalog. Linear in the number of hooks, subscriptions
 * and argument references.
 */
export function planHookCalls(node: IPartNode, catalog: ICatalogView): readonly IHookCallPlan[] {
  /** Hook items of the node. */
  const uses = hookUses(node)
  /** Names declared on this node. */
  const local = new Set(uses.map((use) => use.as))
  /** Events and actions per hook name. */
  const usage = hookUsage(node)
  /** Lifecycle entries that may move first. */
  const first: IHookCallPlan[] = []
  /** Every other entry in authored order. */
  const rest: IHookCallPlan[] = []
  for (const use of uses) {
    /** Plan entry of the item. */
    const entry = planEntry(use, catalog, usage)
    /** Whether the item reads a hook of this node. */
    const dependent = hookArgNames(use).some((name) => local.has(name))
    if (entry.hook.type === HookType.lifecycle && !dependent) first.push(entry)
    else rest.push(entry)
  }
  return [...first, ...rest]
}
