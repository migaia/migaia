/**
 * Rules of the blueprint metadata: node conditions, subscription args and chains, generated command
 * handlers, form bindings, file events, blueprint titles and derive paths.
 */
import {
  argRefs,
  conditionRefs,
  isCondition,
  isConditionOperator,
  isValueRef,
  valueRefKey,
  type ValueRefKey
} from '../binding.ts'
import { inBoundaryFallback } from '../app-shell.ts'
import { catchSteps, eventEntries, type IEventEntry } from '../event-key.ts'
import { checkJsonValue } from '../json-check.ts'
import { COMMAND_META_KEY } from '../platform/command-descriptors.ts'
import { isDefaultStateNamespace, stateNamespaceOf } from '../platform/stores.ts'
import { isRecord } from '../record.ts'
import { isWritableSource, StateSource, stateSourceOf } from '../state-source.ts'
import { PlatformEffect } from '../platform-effects.ts'
import { patchOperations } from '../state-schedule.ts'
import { defineRule, type IRuleContext } from '../rules.ts'
import type { IDescriptor, IJsonSchema, IPartNode } from '../types.ts'
import { inTemplate, isPagingResource } from './behavior-rules.ts'
import { partOf, target } from './shared.ts'
import { STATE_PATH } from './tables.ts'

/** Both built-in phases. */
const BOTH = ['authored', 'resolved'] as const

/** Value layers whose values may be conditions or derive bindings; fixed size five. */
const VALUE_LAYERS = ['props', 'attrs', 'aria', 'data', 'style'] as const

/** Reference kinds allowed in a node `when` and layer conditions. */
const NODE_REFS: ReadonlySet<ValueRefKey> = new Set([
  '$state',
  '$derive',
  '$item',
  '$resource',
  '$route',
  '$hook',
  '$t'
])
/** Reference kinds allowed in a subscription's own `when` and `args` (and form args). */
const SUBSCRIPTION_REFS: ReadonlySet<ValueRefKey> = new Set([
  '$event',
  '$state',
  '$resource',
  '$route',
  '$derive',
  '$item',
  '$hook',
  '$t'
])
/** Reference kinds allowed in `then` steps. */
const STEP_REFS: ReadonlySet<ValueRefKey> = new Set([...SUBSCRIPTION_REFS, '$origin', '$previous'])
/** Reference kinds allowed in the `catch` step. */
const CATCH_REFS: ReadonlySet<ValueRefKey> = new Set([...STEP_REFS, '$error'])
/** Keys of pre-3v step conditions, now rejected. */
const OLD_WHEN_KEYS: readonly string[] = ['code', 'field', 'equals', 'from']

/** Position of a check: allowed reference kinds and whether `$item` is in scope. */
type IRefScope = { readonly allowed: ReadonlySet<ValueRefKey>; readonly template: boolean }

/** True when a reference kind may appear in the scope. */
function refAllowed(ref: unknown, scope: IRefScope): boolean {
  /** Kind of the reference. */
  const key = valueRefKey(ref)
  return key !== undefined && scope.allowed.has(key) && (key !== '$item' || scope.template)
}

/** True for a well-formed condition whose leaves are allowed in the scope. */
function conditionOk(value: unknown, scope: IRefScope): boolean {
  return isCondition(value) && conditionRefs(value).every((ref) => refAllowed(ref, scope))
}

/**
 * True when an argument value is malformed: a `$` key that is neither an allowed reference nor a
 * 1–8 item `$merge` (`$prop` is left to `events.chain`). Recursion depth equals value depth.
 */
function argsBad(value: unknown, scope: IRefScope): boolean {
  if (Array.isArray(value)) return value.some((item) => argsBad(item, scope))
  if (!isRecord(value)) return false
  /** Keys of the object. */
  const keys = Object.keys(value)
  if (keys.some((key) => key.startsWith('$'))) {
    if (keys.length === 1 && keys[0] === '$prop') return false
    if (keys.length === 1 && keys[0] === '$merge')
      return (
        !Array.isArray(value.$merge) ||
        value.$merge.length < 1 ||
        value.$merge.length > 8 ||
        argsBad(value.$merge, scope)
      )
    return !refAllowed(value, scope)
  }
  return Object.values(value).some((child) => argsBad(child, scope))
}

/** True when a value contains a `{ $prop }` placeholder anywhere. */
function hasProp(value: unknown): boolean {
  if (Array.isArray(value)) return value.some(hasProp)
  if (!isRecord(value)) return false
  return typeof value.$prop === 'string' || Object.values(value).some(hasProp)
}

/** True when a value has no `$` key anywhere (a pure literal). */
function isLiteral(value: unknown): boolean {
  if (Array.isArray(value)) return value.every(isLiteral)
  if (!isRecord(value)) return true
  return (
    Object.keys(value).every((key) => !key.startsWith('$')) && Object.values(value).every(isLiteral)
  )
}

/**
 * Reference scope of the node under check. Inside a `boundary.fallback` subtree `$error` reads the
 * boundary's caught error, so it is allowed at every position there.
 */
function scopeOf(context: IRuleContext<unknown>, allowed: ReadonlySet<ValueRefKey>): IRefScope {
  /** Address of the node. */
  const address = context.address as string
  return {
    allowed:
      inBoundaryFallback(address) && !allowed.has('$error')
        ? new Set<ValueRefKey>([...allowed, '$error'])
        : allowed,
    template: inTemplate(context, address)
  }
}

/** Command meta of a descriptor, when present. */
function commandMeta(descriptor: IDescriptor | undefined): Record<string, unknown> | undefined {
  /** Meta value. */
  const meta = descriptor?.meta?.[COMMAND_META_KEY]
  return isRecord(meta) ? meta : undefined
}

/** Reports one issue on the node under check. */
function report(
  context: IRuleContext<unknown>,
  facet: string,
  path: string,
  messageKey: string
): void {
  context.report({ address: context.address as string, facet, path, messageKey })
}

/** Node `when` and layer conditions are well-formed and use allowed references. */
function checkWhenBinding(context: IRuleContext<unknown>): void {
  /** Node under check. */
  const { node } = target(context)
  /** Scope of node conditions. */
  const scope = scopeOf(context, NODE_REFS)
  if (node.when !== undefined && !conditionOk(node.when, scope))
    report(context, 'when', '', 'node.when-binding')
  for (const layer of VALUE_LAYERS)
    for (const [key, value] of Object.entries(node.facets?.[layer] ?? {}))
      if (isConditionOperator(value) && !conditionOk(value, scope))
        report(context, layer, key, 'node.when-binding')
}

/** `$derive` and `$resource` leaves of `when` must exist in the catalog. */
function checkWhenUnknown(context: IRuleContext<unknown>): void {
  /** Node under check. */
  const { node } = target(context)
  if (!isCondition(node.when)) return
  for (const ref of conditionRefs(node.when)) {
    /** Record view of the leaf. */
    const record = ref as unknown as Record<string, unknown>
    /** Referenced id of a derive or resource leaf. */
    const id =
      typeof record.$derive === 'string'
        ? record.$derive
        : typeof record.$resource === 'string'
          ? record.$resource
          : undefined
    if (id !== undefined && context.catalog.get(id) === undefined) {
      report(context, 'when', '', 'node.when-unknown')
      return
    }
  }
}

/** Subscription and form args use allowed references and well-formed `$merge`. */
function checkArgsBinding(context: IRuleContext<unknown>): void {
  /** Node under check. */
  const { node } = target(context)
  /** Scope of subscription args. */
  const scope = scopeOf(context, SUBSCRIPTION_REFS)
  for (const entry of eventEntries(node.facets?.events))
    if (entry.subscription.args !== undefined && argsBad(entry.subscription.args, scope))
      report(context, 'events', `${entry.key}.args`, 'events.args-binding')
  if (node.form?.args !== undefined && argsBad(node.form.args, scope))
    report(context, 'form', 'args', 'events.args-binding')
}

/**
 * First literal mismatch of args against an effect args schema: missing required keys (only when
 * the top level is a plain object without `$merge`) and literal property values.
 */
function argsSchemaMismatch(schema: IJsonSchema, args: unknown): string | undefined {
  if (!isRecord(args) || isValueRef(args) || Object.hasOwn(args, '$merge')) return undefined
  for (const key of Array.isArray(schema.required) ? (schema.required as string[]) : [])
    if (args[key] === undefined) return key
  /** Declared properties. */
  const properties = isRecord(schema.properties) ? schema.properties : {}
  for (const [key, value] of Object.entries(args)) {
    if (!isLiteral(value)) continue
    /** Schema of the property. */
    const property = properties[key]
    if (!isRecord(property)) {
      if (schema.additionalProperties === false) return key
      continue
    }
    /** Mismatch inside the property. */
    const mismatch = checkJsonValue(property, value)
    if (mismatch !== undefined) return mismatch.path === '' ? key : `${key}.${mismatch.path}`
  }
  return undefined
}

/** Literal subscription args must match the handler's args schema (warning). */
function checkArgsSchema(context: IRuleContext<unknown>): void {
  for (const entry of eventEntries(target(context).node.facets?.events)) {
    /** Args schema of the handler. */
    const schema = context.catalog.get(entry.subscription.handler)?.args
    if (schema === undefined || entry.subscription.args === undefined) continue
    /** Mismatching path. */
    const path = argsSchemaMismatch(schema, entry.subscription.args)
    if (path !== undefined)
      report(context, 'events', `${entry.key}.args.${path}`, 'events.args-schema')
  }
}

/** True when one chain step is malformed for the given reference scope. */
function stepBad(context: IRuleContext<unknown>, step: unknown, scope: IRefScope): boolean {
  if (!isRecord(step) || typeof step.handler !== 'string') return true
  if (context.catalog.get(step.handler)?.kind !== 'effect') return true
  if (step.then !== undefined || step.catch !== undefined) return true
  if (step.when !== undefined) {
    if (isRecord(step.when) && OLD_WHEN_KEYS.some((key) => Object.hasOwn(step.when as object, key)))
      return true
    if (!conditionOk(step.when, scope)) return true
  }
  return step.args !== undefined && argsBad(step.args, scope)
}

/**
 * True when a `catch` is malformed: one step, or a non-empty ordered list of steps; every step
 * reads `$error` and carries no chain of its own.
 */
function catchBad(context: IRuleContext<unknown>, value: unknown): boolean {
  /** Steps under check. */
  const steps = Array.isArray(value) ? value : [value]
  if (steps.length === 0) return true
  /** Reference scope of catch steps. */
  const scope = scopeOf(context, CATCH_REFS)
  return steps.some((step) => stepBad(context, step, scope))
}

/** True when the subscription's chain fields are malformed. */
function chainBad(context: IRuleContext<unknown>, entry: IEventEntry): boolean {
  /** Subscription under check. */
  const subscription = entry.subscription as unknown as Record<string, unknown>
  if (
    subscription.into !== undefined &&
    (typeof subscription.into !== 'string' || !STATE_PATH.test(subscription.into))
  )
    return true
  if (
    subscription.when !== undefined &&
    !conditionOk(subscription.when, scopeOf(context, SUBSCRIPTION_REFS))
  )
    return true
  if (subscription.then !== undefined) {
    if (!Array.isArray(subscription.then)) return true
    for (const step of subscription.then)
      if (stepBad(context, step, scopeOf(context, STEP_REFS))) return true
  }
  if (subscription.catch !== undefined && catchBad(context, subscription.catch)) return true
  return [subscription.args, subscription.when, subscription.then, subscription.catch].some(hasProp)
}

/** Chains: effect steps, one level, valid `into`, conditions and reference positions, no `$prop`. */
function checkChain(context: IRuleContext<unknown>): void {
  for (const entry of eventEntries(target(context).node.facets?.events))
    if (chainBad(context, entry)) report(context, 'events', entry.key, 'events.chain')
}

/** Secret outputs must not be written to a persistable `into` namespace. */
function checkSecretInto(context: IRuleContext<unknown>): void {
  for (const entry of eventEntries(target(context).node.facets?.events)) {
    /** Secret output paths of the handler. */
    const secret = commandMeta(context.catalog.get(entry.subscription.handler))?.secret
    /** Target state path. */
    const into = entry.subscription.into
    if (
      Array.isArray(secret) &&
      secret.length > 0 &&
      typeof into === 'string' &&
      !isDefaultStateNamespace(stateNamespaceOf(into))
    )
      report(context, 'events', entry.key, 'events.secret-into')
  }
}

/**
 * Literal state path a `part.set-state@1` call writes: a dot path, or the leading string segments
 * of a segment list joined with `.`; undefined when the path starts with a reference.
 */
function setStatePath(handler: string, args: unknown): string | undefined {
  if (handler !== PlatformEffect.setState || !isRecord(args)) return undefined
  /** Authored path argument. */
  const path = args.path
  if (typeof path === 'string') return path
  if (!Array.isArray(path)) return undefined
  /** Leading literal segments. */
  const head: string[] = []
  for (const segment of path) {
    if (typeof segment !== 'string') break
    head.push(segment)
  }
  return head.length === 0 ? undefined : head.join('.')
}

/**
 * Every literal state path one subscription writes: `into`, each `part.set-state@1` path and each
 * operation path of `state.patch@1`, as far as its leading segments are literal.
 */
function writeTargets(subscription: IEventEntry['subscription']): string[] {
  /** Targets in authoring order. */
  const targets: string[] = []
  if (typeof subscription.into === 'string') targets.push(subscription.into)
  /** Handler and chain calls. */
  const calls = [subscription, ...(subscription.then ?? []), ...catchSteps(subscription)]
  for (const call of calls) {
    /** Literal path of a state write. */
    const path = setStatePath(call.handler, call.args)
    if (path !== undefined) targets.push(path)
    if (call.handler !== PlatformEffect.statePatch) continue
    for (const op of patchOperations(call.args)) {
      /** Literal head of the operation's path. */
      const head = setStatePath(PlatformEffect.setState, { path: op.path })
      if (head !== undefined) targets.push(head)
    }
  }
  return targets
}

/**
 * True when a write breaks its namespace's source class: the class is read-only (`props`,
 * `resource`), or it is `signals` and the path is not under the writing part's own address
 * (`<namespace>.<address>`). Unknown namespaces are left to the registration check.
 */
function sourceWriteBad(context: IRuleContext<unknown>, path: string): boolean {
  /** Namespace of the target. */
  const namespace = stateNamespaceOf(path)
  /** Declared class of the namespace. */
  const source = stateSourceOf(namespace, context.catalog.stores?.() ?? [])
  if (source === undefined) return false
  if (!isWritableSource(source)) return true
  if (source !== StateSource.signals) return false
  /** Own prefix of the writing part. */
  const own = `${namespace}.${context.address as string}`
  return path !== own && !path.startsWith(`${own}.`)
}

/** Writes respect source classes: no read-only class, `signals` only under the part's own address. */
function checkSourceWrite(context: IRuleContext<unknown>): void {
  for (const entry of eventEntries(target(context).node.facets?.events))
    if (writeTargets(entry.subscription).some((path) => sourceWriteBad(context, path)))
      report(context, 'events', entry.key, 'state.source-write')
}

/** A paging resource used as a "load more" handler carries no args, into or chain. */
function checkPagingHandler(context: IRuleContext<unknown>): void {
  for (const entry of eventEntries(target(context).node.facets?.events)) {
    /** Subscription under check. */
    const subscription = entry.subscription
    if (
      isPagingResource(context.catalog.get(subscription.handler)) &&
      (subscription.args !== undefined ||
        subscription.into !== undefined ||
        subscription.then !== undefined ||
        subscription.catch !== undefined)
    )
      report(context, 'events', entry.key, 'events.paging-handler')
  }
}

/** A subscription `version` is a value reference on a handler whose meta takes a version. */
function checkVersionBinding(context: IRuleContext<unknown>): void {
  for (const entry of eventEntries(target(context).node.facets?.events)) {
    /** Version source. */
    const version = entry.subscription.version
    if (version === undefined) continue
    if (
      !isValueRef(version) ||
      commandMeta(context.catalog.get(entry.subscription.handler))?.version === undefined
    )
      report(context, 'events', `${entry.key}.version`, 'events.version-binding')
  }
}

/** True for an array of strings. */
function isStringList(value: unknown): boolean {
  return Array.isArray(value) && value.every((item) => typeof item === 'string')
}

/** True when a command meta has the `ICommandDescriptorMeta` shape. */
function isCommandMeta(meta: Record<string, unknown>): boolean {
  return (
    typeof meta.name === 'string' &&
    (meta.kind === 'read' || meta.kind === 'write') &&
    typeof meta.transport === 'string' &&
    (meta.idempotency === 'key' || meta.idempotency === 'none') &&
    isStringList(meta.scope) &&
    isStringList(meta.tags) &&
    (meta.invalidates === undefined || isStringList(meta.invalidates)) &&
    (meta.secret === undefined || isStringList(meta.secret)) &&
    (meta.version === undefined ||
      (isRecord(meta.version) && meta.version.field === 'expectedVersion')) &&
    (meta.paging === undefined ||
      (isRecord(meta.paging) && meta.paging.cursor === 'cursor' && meta.paging.next === 'next'))
  )
}

/** Handlers carrying `meta['part.command']` must carry a well-formed command meta. */
function checkDescriptorMeta(context: IRuleContext<unknown>): void {
  /** Node under check. */
  const { node } = target(context)
  for (const entry of eventEntries(node.facets?.events)) {
    /** Subscription under check. */
    const subscription = entry.subscription
    /** Handler ids of the subscription and its steps. */
    const handlers = [
      subscription.handler,
      ...(Array.isArray(subscription.then) ? subscription.then.map((step) => step.handler) : [])
    ]
    for (const step of catchSteps(subscription)) handlers.push(String(step.handler))
    for (const handler of handlers) {
      /** Meta value of the handler. */
      const meta = context.catalog.get(handler)?.meta?.[COMMAND_META_KEY]
      if (meta !== undefined && (!isRecord(meta) || !isCommandMeta(meta))) {
        report(context, 'events', entry.key, 'command.descriptor-meta')
        break
      }
    }
  }
}

/** Effect descriptor of a form binding when it is an effect with an object args schema. */
function formEffect(context: IRuleContext<unknown>, node: IPartNode): IDescriptor | undefined {
  /** Descriptor of the form effect. */
  const effect = node.form === undefined ? undefined : context.catalog.get(node.form.effect)
  return effect?.kind === 'effect' && isRecord(effect.args) && effect.args.type === 'object'
    ? effect
    : undefined
}

/** The form effect is an effect with an object args schema. */
function checkFormEffect(context: IRuleContext<unknown>): void {
  /** Node under check. */
  const { node } = target(context)
  if (node.form !== undefined && formEffect(context, node) === undefined)
    report(context, 'form', 'effect', 'form.effect')
}

/** Shown fields are top-level fields of the effect args schema. */
function checkFormFields(context: IRuleContext<unknown>): void {
  /** Node under check. */
  const { node } = target(context)
  /** Effect of the form. */
  const effect = formEffect(context, node)
  if (effect === undefined || node.form?.fields === undefined) return
  /** Declared properties. */
  const properties = isRecord(effect.args?.properties) ? effect.args.properties : {}
  if (node.form.fields.some((field) => !Object.hasOwn(properties, field)))
    report(context, 'form', 'fields', 'form.fields')
}

/** The form state path is a valid state path. */
function checkFormState(context: IRuleContext<unknown>): void {
  /** Form binding of the node. */
  const form = target(context).node.form
  if (form !== undefined && (typeof form.state !== 'string' || !STATE_PATH.test(form.state)))
    report(context, 'form', 'state', 'form.state')
}

/** An effect needing a version has a version source: `version` or `initial`. */
function checkFormVersion(context: IRuleContext<unknown>): void {
  /** Node under check. */
  const { node } = target(context)
  /** Form binding. */
  const form = node.form
  if (form === undefined || form.version !== undefined || form.initial !== undefined) return
  if (commandMeta(context.catalog.get(form.effect))?.version !== undefined)
    report(context, 'form', 'version', 'form.version')
}

/** File events carry no `detail`; `$event: 'files…'` reads only events declaring `files`. */
function checkFiles(context: IRuleContext<unknown>): void {
  /** Node under check. */
  const { node } = target(context)
  /** Event declarations of the part. */
  const declarations = partOf(context, node)?.events ?? {}
  for (const entry of eventEntries(node.facets?.events)) {
    /** Declaration of the event. */
    const declaration = entry.subscription.native === true ? undefined : declarations[entry.name]
    /** Whether args read the file list. */
    const readsFiles = argRefs(entry.subscription.args, '').some((found) => {
      /** Event path of a `$event` reference. */
      const path = (found.ref as { readonly $event?: unknown }).$event
      return typeof path === 'string' && (path === 'files' || path.startsWith('files.'))
    })
    if (
      (declaration?.files === true && declaration.detail !== undefined) ||
      (readsFiles && declaration?.files !== true)
    )
      report(context, 'events', entry.key, 'events.files')
  }
}

/** Number of code points of a string. */
function codePoints(text: string): number {
  /** Counted code points. */
  let count = 0
  for (const _ of text) count += 1
  return count
}

/** The blueprint title is 1–200 code points or a value reference. */
function checkTitle(context: IRuleContext<unknown>): void {
  /** Title of the blueprint. */
  const title = context.index.blueprint.title as unknown
  if (title === undefined || isValueRef(title)) return
  if (typeof title === 'string' && codePoints(title) >= 1 && codePoints(title) <= 200) return
  /** Address of the root node. */
  const root = context.index.entries().next().value?.address as string
  context.report({ address: root, facet: 'title', path: '', messageKey: 'blueprint.title' })
}

/** True when a derive binding carries a malformed `path`. */
function derivePathBad(value: unknown): boolean {
  if (!isRecord(value) || typeof value.$derive !== 'string' || !Object.hasOwn(value, 'path'))
    return false
  return typeof value.path !== 'string' || value.path === '' || value.path.split('.').includes('')
}

/** Derive paths are non-empty dot paths without empty segments and never on motion state binds. */
function checkDerivePath(context: IRuleContext<unknown>): void {
  /** Node under check. */
  const { node } = target(context)
  for (const layer of VALUE_LAYERS)
    for (const [key, value] of Object.entries(node.facets?.[layer] ?? {}))
      if (derivePathBad(value)) report(context, layer, key, 'binding.derive-path')
  for (const leaf of isCondition(node.when) ? conditionRefs(node.when) : [])
    if (derivePathBad(leaf)) report(context, 'when', '', 'binding.derive-path')
  for (const entry of eventEntries(node.facets?.events))
    for (const found of argRefs(entry.subscription.args, ''))
      if (derivePathBad(found.ref))
        report(context, 'events', `${entry.key}.args`, 'binding.derive-path')
  /** Motion state binding. */
  const bind = node.facets?.motion?.state?.bind
  if (isRecord(bind) && Object.hasOwn(bind, 'path'))
    report(context, 'motion', 'state.bind', 'binding.derive-path')
}

/** Snapshot fields an async derive's `path` starts with. */
const SNAPSHOT_FIELDS: ReadonlySet<string> = new Set(['status', 'data', 'error'])

/** Derive references among a node's bound layer values and `when` leaves (not events). */
function boundDeriveRefs(
  node: IPartNode
): { readonly ref: Record<string, unknown>; readonly facet: string; readonly path: string }[] {
  /** References found. */
  const found: { ref: Record<string, unknown>; facet: string; path: string }[] = []
  for (const layer of VALUE_LAYERS)
    for (const [key, value] of Object.entries(node.facets?.[layer] ?? {}))
      if (isRecord(value) && typeof value.$derive === 'string')
        found.push({ ref: value, facet: layer, path: key })
  for (const leaf of isCondition(node.when) ? conditionRefs(node.when) : [])
    if (isRecord(leaf) && typeof (leaf as Record<string, unknown>).$derive === 'string')
      found.push({ ref: leaf as Record<string, unknown>, facet: 'when', path: '' })
  return found
}

/** Async derives that do not cache may not be bound to the interface (one computation per render). */
function checkUncachedBinding(context: IRuleContext<unknown>): void {
  /** Node under check. */
  const { node } = target(context)
  for (const found of boundDeriveRefs(node)) {
    /** Descriptor of the derive. */
    const descriptor = context.catalog.get(String(found.ref.$derive))
    if (descriptor?.async === true && descriptor.cache === false)
      report(context, found.facet, found.path, 'derive.uncached-binding')
  }
}

/**
 * True when a derive path does not fit the derive: `data.` on a sync one, a non-snapshot field on
 * an async one.
 */
function asyncPathBad(context: IRuleContext<unknown>, ref: Record<string, unknown>): boolean {
  if (typeof ref.path !== 'string' || ref.path === '') return false
  /** Descriptor of the derive. */
  const descriptor = context.catalog.get(String(ref.$derive))
  if (descriptor === undefined) return false
  /** First segment of the path. */
  const head = ref.path.split('.')[0] as string
  return descriptor.async === true ? !SNAPSHOT_FIELDS.has(head) : head === 'data'
}

/** Paths of derive references must match whether the derive yields a value or a snapshot. */
function checkAsyncPath(context: IRuleContext<unknown>): void {
  /** Node under check. */
  const { node } = target(context)
  for (const found of boundDeriveRefs(node))
    if (asyncPathBad(context, found.ref))
      report(context, found.facet, found.path, 'derive.async-path')
  for (const entry of eventEntries(node.facets?.events))
    for (const located of argRefs(entry.subscription.args, ''))
      if (
        isRecord(located.ref) &&
        typeof (located.ref as Record<string, unknown>).$derive === 'string' &&
        asyncPathBad(context, located.ref as Record<string, unknown>)
      )
        report(context, 'events', `${entry.key}.args`, 'derive.async-path')
}

/** Derive descriptors in the catalog must declare `async` as a boolean (checked per bound derive). */
function checkAsyncDeclared(context: IRuleContext<unknown>): void {
  /** Node under check. */
  const { node } = target(context)
  for (const found of boundDeriveRefs(node)) {
    /** Descriptor of the derive. */
    const descriptor = context.catalog.get(String(found.ref.$derive)) as
      | { async?: unknown }
      | undefined
    if (descriptor?.async !== undefined && typeof descriptor.async !== 'boolean')
      report(context, found.facet, found.path, 'derive.async-declared')
  }
}

/** Builds one part-scope error rule of this file. */
function partRule(
  id: string,
  check: (context: IRuleContext<unknown>) => void,
  severity: 'error' | 'warning' = 'error'
) {
  return defineRule({ id, scope: 'part', phase: BOTH, severity, check })
}

/** Blueprint metadata rules; twenty rules in total. */
export const metadataRules = [
  partRule('node.when-binding', checkWhenBinding),
  partRule('derive.uncached-binding', checkUncachedBinding),
  partRule('derive.async-path', checkAsyncPath, 'warning'),
  partRule('derive.async-declared', checkAsyncDeclared),
  partRule('node.when-unknown', checkWhenUnknown),
  partRule('events.args-binding', checkArgsBinding),
  partRule('events.args-schema', checkArgsSchema, 'warning'),
  partRule('events.chain', checkChain),
  partRule('events.secret-into', checkSecretInto),
  partRule('state.source-write', checkSourceWrite),
  partRule('events.paging-handler', checkPagingHandler),
  partRule('events.version-binding', checkVersionBinding),
  partRule('command.descriptor-meta', checkDescriptorMeta),
  partRule('form.effect', checkFormEffect),
  partRule('form.fields', checkFormFields),
  partRule('form.state', checkFormState),
  partRule('form.version', checkFormVersion),
  partRule('events.files', checkFiles),
  defineRule({
    id: 'blueprint.title',
    scope: 'blueprint',
    phase: BOTH,
    severity: 'error',
    check: checkTitle
  }),
  partRule('binding.derive-path', checkDerivePath)
]
