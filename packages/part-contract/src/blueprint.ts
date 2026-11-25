import { isValidName } from './address.ts'
import { isRecord } from './record.ts'
import { eventKeyProblem, isModifierRef } from './event-key.ts'
import { PartContractErrorCode } from './error-code.ts'
import { PartContractErrorText } from './error-text.ts'
import { createPartContractError } from './errors.ts'
import { isHookName, SubscriptionConcurrency } from './hooks.ts'
import type { IBlueprint, IPartNode } from './types.ts'

/** Throws `BLUEPRINT_INVALID` with the structural problem as cause. */
function invalid(problem: string): never {
  throw createPartContractError(
    PartContractErrorCode.blueprintInvalid,
    PartContractErrorText.blueprintShape,
    new TypeError(problem)
  )
}

/** Validates the events record of a node: shorthand keys and modifier references. */
function checkEvents(events: unknown, path: string): void {
  if (events === undefined) return
  if (!isRecord(events)) invalid(PartContractErrorText.nodeShape(path))
  for (const [key, subscription] of Object.entries(events)) {
    /** Malformed shorthand segment, if any. */
    const problem = eventKeyProblem(key)
    if (problem !== undefined) invalid(PartContractErrorText.eventKey(key, problem))
    if (!isRecord(subscription)) invalid(PartContractErrorText.nodeShape(`${path}/${key}`))
    if (
      subscription.concurrency !== undefined &&
      !Object.hasOwn(SubscriptionConcurrency, String(subscription.concurrency))
    )
      invalid(PartContractErrorText.concurrencyInvalid(`${path}/${key}`))
    if (subscription.transition !== undefined && !isHookName(subscription.transition))
      invalid(PartContractErrorText.transitionInvalid(`${path}/${key}`))
    /** Explicit modifier references. */
    const modifiers = subscription.modifiers
    if (modifiers === undefined) continue
    if (!Array.isArray(modifiers)) invalid(PartContractErrorText.modifierRef(`${path}/${key}`))
    modifiers.forEach((ref, position) => {
      if (!isModifierRef(ref))
        invalid(PartContractErrorText.modifierRef(`${path}/${key}/modifiers/${position}`))
    })
  }
}

/** Validates one node and its subtree; recursion depth equals tree depth. */
function checkNode(value: unknown, path: string): void {
  if (!isRecord(value) || typeof value.tag !== 'string' || value.tag === '')
    invalid(PartContractErrorText.nodeShape(path))
  if (value.id !== undefined && (typeof value.id !== 'string' || !isValidName(value.id)))
    invalid(PartContractErrorText.nameInvalid(String(value.id)))
  if (value.facets !== undefined && !isRecord(value.facets))
    invalid(PartContractErrorText.nodeShape(path))
  if (isRecord(value.facets)) checkEvents(value.facets.events, `${path}/facets/events`)
  if (value.hooks !== undefined) checkHooks(value.hooks, `${path}/hooks`)
  if (value.state !== undefined) checkState(value.state, `${path}/state`)
  if (value.boundary !== undefined) checkBoundary(value.boundary, `${path}/boundary`)
  /** Slot map of the node, if any. */
  const slots = isRecord(value.facets) ? value.facets.slots : undefined
  if (slots !== undefined) {
    if (!isRecord(slots)) invalid(PartContractErrorText.nodeShape(path))
    for (const [name, members] of Object.entries(slots)) {
      if (!isValidName(name)) invalid(PartContractErrorText.nameInvalid(name))
      if (!Array.isArray(members))
        invalid(PartContractErrorText.nodeShape(`${path}/facets/slots/${name}`))
      members.forEach((member, position) =>
        checkNode(member, `${path}/facets/slots/${name}/${position}`)
      )
    }
  }
  if (value.children !== undefined) {
    if (!Array.isArray(value.children)) invalid(PartContractErrorText.nodeShape(path))
    value.children.forEach((child, position) => checkNode(child, `${path}/children/${position}`))
  }
  if (value.template !== undefined) {
    if (!isRecord(value.template) || typeof value.template.itemKey !== 'string')
      invalid(PartContractErrorText.nodeShape(`${path}/template`))
    if (value.template.virtual !== undefined)
      checkVirtual(value.template.virtual, `${path}/template/virtual`)
    checkNode(value.template.node, `${path}/template/node`)
  }
}

/**
 * A node's hook layer is a list of records with string `as` and `use`; names, order, scope and
 * `when` are rule checks (`hook.*`), not structure.
 */
function checkHooks(hooks: unknown, path: string): void {
  if (!Array.isArray(hooks)) invalid(PartContractErrorText.hooksShape(path))
  for (const item of hooks)
    if (
      !isRecord(item) ||
      typeof item.as !== 'string' ||
      typeof item.use !== 'string' ||
      (item.args !== undefined && !isRecord(item.args))
    )
      invalid(PartContractErrorText.hooksShape(path))
}

/** A node `state` is a record with an optional string `reducer` and an optional `initial` record. */
function checkState(state: unknown, path: string): void {
  if (
    !isRecord(state) ||
    (state.reducer !== undefined && typeof state.reducer !== 'string') ||
    (state.initial !== undefined && !isRecord(state.initial))
  )
    invalid(PartContractErrorText.stateShape(path))
}

/**
 * A node `boundary` is a record whose `fallback` (when present) names a fragment with a string and
 * carries an optional props record, and whose `resetOn` (when present) is an array. Whether the
 * fragment exists and each `resetOn` item is a value reference are rule checks (`boundary.*`).
 */
function checkBoundary(boundary: unknown, path: string): void {
  /** Fallback of the layer. */
  const fallback = isRecord(boundary) ? boundary.fallback : undefined
  if (
    !isRecord(boundary) ||
    (fallback !== undefined &&
      (!isRecord(fallback) ||
        typeof fallback.fragment !== 'string' ||
        (fallback.props !== undefined && !isRecord(fallback.props)))) ||
    (boundary.resetOn !== undefined && !Array.isArray(boundary.resetOn))
  )
    invalid(PartContractErrorText.boundaryShape(path))
}

/**
 * A template's virtual settings need a positive finite `itemHeight` and a non-negative integer
 * `overscan`.
 */
function checkVirtual(virtual: unknown, path: string): void {
  if (
    !isRecord(virtual) ||
    typeof virtual.itemHeight !== 'number' ||
    !Number.isFinite(virtual.itemHeight) ||
    virtual.itemHeight <= 0 ||
    (virtual.overscan !== undefined &&
      (!Number.isInteger(virtual.overscan) || (virtual.overscan as number) < 0))
  )
    invalid(PartContractErrorText.virtualInvalid(path))
}

/** Freezes a validated plain value tree so rules and enhancers cannot mutate it in place. */
function deepFreeze(value: unknown): void {
  if (typeof value !== 'object' || value === null || Object.isFrozen(value)) return
  Object.freeze(value)
  for (const child of Object.values(value)) deepFreeze(child)
}

/**
 * Validates and freezes a blueprint document. Throws `BLUEPRINT_INVALID` with the first structural
 * problem on `cause`; the returned blueprint is the same object, deeply frozen.
 */
export function parseBlueprint(input: unknown): IBlueprint {
  if (
    !isRecord(input) ||
    typeof input.id !== 'string' ||
    input.id === '' ||
    !Number.isInteger(input.version)
  )
    invalid(PartContractErrorText.blueprintShape)
  checkNode(input.root, '/root')
  deepFreeze(input)
  return input as unknown as IBlueprint
}

/** Narrows an unknown node value; used by consumers that walk nodes they did not parse. */
export function isPartNode(value: unknown): value is IPartNode {
  return isRecord(value) && typeof value.tag === 'string'
}
