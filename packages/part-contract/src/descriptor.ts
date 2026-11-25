import { PartContractErrorCode } from './error-code.ts'
import { isRecord } from './record.ts'
import { PartContractErrorText } from './error-text.ts'
import { createPartContractError } from './errors.ts'
import { checkLayoutBehavior } from './layout.ts'
import { checkDataBehavior, checkModelBody } from './data-checks.ts'
import { isDescriptorId } from './descriptor-id.ts'
import { BuiltinKind, checkEditorHints } from './editor-hints.ts'
import { HookType } from './hooks.ts'
import { checkMessageMeta, checkMessagesDescriptor, MESSAGE_META_KEY } from './i18n.ts'
import { HTTP_API_KIND } from './request-layer.ts'
import type { IDescriptor, IKindSchema } from './types.ts'

/** Event kinds a modifier may name; fixed size three. */
const MODIFIER_EVENT_KINDS: ReadonlySet<string> = new Set(['dom', 'custom', 'component'])
/** Meta key of generated command descriptors; a part carrying it depends on a command. */
const COMMAND_META_KEY = 'part.command'

/** True when a kind is one of the ten built-in kinds (fixed-size constant object lookup). */
function isBuiltinKind(kind: string): boolean {
  return Object.hasOwn(BuiltinKind, kind)
}

/** True for a non-empty array. */
function isNonEmptyList(value: unknown): boolean {
  return Array.isArray(value) && value.length > 0
}

/**
 * Parts are primitives: a part declaring `reads`, `writes` or command meta depends on a command or
 * resource and is rejected. `behavior.resource` only says how the part receives a snapshot.
 */
function checkPartDependency(descriptor: Record<string, unknown>): void {
  if (
    isNonEmptyList(descriptor.reads) ||
    isNonEmptyList(descriptor.writes) ||
    (isRecord(descriptor.meta) && descriptor.meta[COMMAND_META_KEY] !== undefined)
  )
    invalid(PartContractErrorText.partDependency(String(descriptor.id)))
}
/** Namespaced meta key grammar: at least one dot between non-empty parts. */
const META_KEY_PATTERN = /^[A-Za-z0-9_-]+(\.[A-Za-z0-9_-]+)+$/

/** True for `false` or `{ key?: string[], ttl?: number ≥ 0 }`. */
function isDeriveCache(value: unknown): boolean {
  if (value === false) return true
  if (!isRecord(value)) return false
  if (
    value.key !== undefined &&
    !(Array.isArray(value.key) && value.key.every((name) => typeof name === 'string'))
  )
    return false
  return (
    value.ttl === undefined ||
    (typeof value.ttl === 'number' && Number.isFinite(value.ttl) && value.ttl >= 0)
  )
}

/** Derive fields: `async` a boolean, `cache` a cache policy, `deps` a list of names. */
function checkDerive(descriptor: Record<string, unknown>): void {
  if (descriptor.async !== undefined && typeof descriptor.async !== 'boolean')
    invalid(PartContractErrorText.descriptorShape)
  if (descriptor.cache !== undefined && !isDeriveCache(descriptor.cache))
    invalid(PartContractErrorText.descriptorShape)
  if (
    descriptor.deps !== undefined &&
    !(Array.isArray(descriptor.deps) && descriptor.deps.every((name) => typeof name === 'string'))
  )
    invalid(PartContractErrorText.descriptorShape)
}

/** Throws `DESCRIPTOR_INVALID` with the problem message. */
function invalid(message: string): never {
  throw createPartContractError(PartContractErrorCode.descriptorInvalid, message)
}

/**
 * Validates a descriptor's common fields and returns it unchanged. Extension kinds come only from
 * the caller's table, so two hosts in one realm never share kind state.
 */
export function validateDescriptor(
  descriptor: unknown,
  options?: { readonly kinds?: ReadonlyMap<string, IKindSchema> }
): IDescriptor {
  if (
    !isRecord(descriptor) ||
    typeof descriptor.kind !== 'string' ||
    typeof descriptor.id !== 'string'
  )
    invalid(PartContractErrorText.descriptorShape)
  if (!isDescriptorId(descriptor.id)) invalid(PartContractErrorText.descriptorId(descriptor.id))
  /** Extension kind schema, when the kind is not built in. */
  const extension = isBuiltinKind(descriptor.kind)
    ? undefined
    : options?.kinds?.get(descriptor.kind)
  if (!isBuiltinKind(descriptor.kind) && extension === undefined)
    invalid(PartContractErrorText.descriptorKind(descriptor.kind))
  for (const field of extension?.required ?? [])
    if (descriptor[field] === undefined) invalid(PartContractErrorText.descriptorShape)
  // An interface table's `meta` is request data for interceptors (any JSON value), not descriptor
  // metadata, so the namespaced-key rule does not apply to it.
  if (descriptor.meta !== undefined && descriptor.kind !== HTTP_API_KIND) {
    if (!isRecord(descriptor.meta)) invalid(PartContractErrorText.descriptorShape)
    for (const key of Object.keys(descriptor.meta))
      if (!META_KEY_PATTERN.test(key)) invalid(PartContractErrorText.descriptorMeta(key))
    if (descriptor.meta[MESSAGE_META_KEY] !== undefined)
      checkMessageMeta(descriptor.id, descriptor.meta[MESSAGE_META_KEY])
  }
  if (descriptor.budget !== undefined) checkBudget(descriptor.budget)
  if (descriptor.editor !== undefined) checkEditorHints(descriptor)
  if (descriptor.kind === 'part') checkPartDependency(descriptor)
  if (descriptor.kind === 'modifier') checkModifier(descriptor)
  if (descriptor.kind === 'fragment') checkFragment(descriptor)
  if (descriptor.kind === 'derive') checkDerive(descriptor)
  if (descriptor.kind === 'hook') checkHook(descriptor)
  if (descriptor.kind === 'reducer') checkReducer(descriptor)
  if (descriptor.kind === 'messages') checkMessagesDescriptor(descriptor)
  if (
    descriptor.kind === 'part' &&
    isRecord(descriptor.behavior) &&
    descriptor.behavior.layout !== undefined
  )
    checkLayoutBehavior(descriptor.behavior.layout)
  if (descriptor.kind === 'part') checkDataBehavior(descriptor)
  if (descriptor.kind === 'model') checkModelBody(descriptor)
  return descriptor as unknown as IDescriptor
}

/**
 * A hook declares a known `type`, a boolean `async`, `deps` as names, `actions` as a record of
 * argument schemas and `events` as custom event declarations.
 */
function checkHook(descriptor: Record<string, unknown>): void {
  if (descriptor.type !== undefined && !Object.hasOwn(HookType, String(descriptor.type)))
    invalid(PartContractErrorText.descriptorShape)
  if (descriptor.async !== undefined && typeof descriptor.async !== 'boolean')
    invalid(PartContractErrorText.descriptorShape)
  if (
    descriptor.deps !== undefined &&
    !(Array.isArray(descriptor.deps) && descriptor.deps.every((name) => typeof name === 'string'))
  )
    invalid(PartContractErrorText.descriptorShape)
  if (
    descriptor.actions !== undefined &&
    (!isRecord(descriptor.actions) || !Object.values(descriptor.actions).every(isRecord))
  )
    invalid(PartContractErrorText.descriptorShape)
  if (
    descriptor.events !== undefined &&
    (!isRecord(descriptor.events) ||
      !Object.values(descriptor.events).every(
        (declaration) => isRecord(declaration) && declaration.kind === 'custom'
      ))
  )
    invalid(PartContractErrorText.descriptorShape)
}

/** A reducer declares `actions` as a record of payload schemas. */
function checkReducer(descriptor: Record<string, unknown>): void {
  if (
    descriptor.actions !== undefined &&
    (!isRecord(descriptor.actions) || !Object.values(descriptor.actions).every(isRecord))
  )
    invalid(PartContractErrorText.descriptorShape)
}

/** True for a positive finite number. */
function isPositive(value: unknown): boolean {
  return typeof value === 'number' && Number.isFinite(value) && value > 0
}

/** A budget is an object whose `size` and `render`, when present, are positive finite numbers. */
function checkBudget(budget: unknown): void {
  if (
    !isRecord(budget) ||
    (budget.size !== undefined && !isPositive(budget.size)) ||
    (budget.render !== undefined && !isPositive(budget.render))
  )
    invalid(PartContractErrorText.budgetInvalid)
}

/** A modifier declares its event kinds and whether it moves the listener. */
function checkModifier(descriptor: Record<string, unknown>): void {
  /** Declared event kinds. */
  const kinds = descriptor.eventKinds
  if (
    !Array.isArray(kinds) ||
    kinds.length === 0 ||
    !kinds.every((kind) => MODIFIER_EVENT_KINDS.has(String(kind))) ||
    typeof descriptor.placement !== 'boolean'
  )
    invalid(PartContractErrorText.descriptorShape)
}

/** True for a `{ $prop }` placeholder. */
function isParam(value: unknown): boolean {
  return isRecord(value) && typeof value.$prop === 'string'
}

/** True for a `{ $slot }` placeholder. */
function isSlotPlaceholder(value: unknown): value is { readonly $slot: string } {
  return isRecord(value) && typeof value.$slot === 'string'
}

/**
 * Walks a fragment subtree: ids, tags and slot names must be literal, and each `{ $slot }` name
 * appears at most once. Recursion depth equals the subtree depth.
 */
function checkFragmentNode(id: string, node: unknown, seenSlots: Set<string>): void {
  if (!isRecord(node) || typeof node.tag !== 'string' || isParam(node.id) || isParam(node.tag))
    invalid(PartContractErrorText.fragmentBody(id))
  /** Facet slot groups of the node. */
  const slots = isRecord(node.facets) ? node.facets.slots : undefined
  if (isRecord(slots))
    for (const members of Object.values(slots))
      for (const member of Array.isArray(members) ? members : [])
        checkFragmentNode(id, member, seenSlots)
  for (const child of Array.isArray(node.children) ? node.children : []) {
    if (!isSlotPlaceholder(child)) {
      checkFragmentNode(id, child, seenSlots)
      continue
    }
    if (seenSlots.has(child.$slot)) invalid(PartContractErrorText.fragmentBody(id))
    seenSlots.add(child.$slot)
  }
  if (isRecord(node.template)) checkFragmentNode(id, node.template.node, seenSlots)
}

/** A fragment carries a subtree whose placeholders keep addresses independent of parameters. */
function checkFragment(descriptor: Record<string, unknown>): void {
  /** Fragment body. */
  const body = descriptor.fragment
  /** Descriptor id for messages. */
  const id = String(descriptor.id)
  if (!isRecord(body)) invalid(PartContractErrorText.fragmentBody(id))
  checkFragmentNode(id, body.node, new Set())
}
