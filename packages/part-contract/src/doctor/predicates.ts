/**
 * Rule predicates shared by the built-in rules and editor filtering (only legal options). Each is a
 * pure function; "not decided here" inputs answer true and are left to the existence rules.
 */
import { tagSegmentName } from '../address.ts'
import { materialCategoryOf } from '../editor-hints.ts'
import { modifierId } from '../event-key.ts'
import { parseHookEvent } from '../hooks.ts'
import type {
  ICatalogView,
  IDescriptor,
  IEventDeclaration,
  IModifierRef,
  ISlotDeclaration
} from '../types.ts'
import { eventSourceOf } from './event-sources.ts'
import { DOM_EVENTS, INTERACTIVE_ELEMENTS, INTERACTIVE_ROLES } from './tables.ts'

/** True when a part may subscribe the event: declared, a DOM event, or emitted by an event source. */
export function isSubscribableEvent(
  catalog: ICatalogView,
  part: IDescriptor | undefined,
  name: string
): boolean {
  return (
    part?.events?.[name] !== undefined ||
    DOM_EVENTS.has(name) ||
    parseHookEvent(name) !== undefined ||
    eventSourceOf(catalog, name) !== undefined
  )
}

/** True when a handler descriptor is an effect; `undefined` is left to the existence rule. */
export function isEffectHandler(descriptor: IDescriptor | undefined): boolean {
  return descriptor === undefined || descriptor.kind === 'effect'
}

/**
 * True when a modifier applies to an event kind: no declared `eventKinds` applies to every kind
 * (component callbacks included); otherwise the kind must be listed.
 */
export function modifierAppliesTo(
  modifier: IDescriptor,
  eventKind: IEventDeclaration['kind']
): boolean {
  return modifier.eventKinds === undefined || modifier.eventKinds.includes(eventKind)
}

/**
 * Placement part of `canAddModifier`: a modifier that moves the listener is allowed only when no
 * placement modifier is present and the node is not delegated by a template host.
 */
export function placementAllowed(
  modifier: IDescriptor | undefined,
  placementPresent: boolean,
  delegated: boolean
): boolean {
  return modifier?.placement !== true || (!placementPresent && !delegated)
}

/**
 * True when `modifier` can be added to a subscription that already has `present`: not already
 * present, and its placement rule holds. Linear in `present`.
 */
export function canAddModifier(
  catalog: ICatalogView,
  present: readonly IModifierRef[],
  modifier: IDescriptor,
  delegated: boolean
): boolean {
  /** Whether a placement modifier is already present. */
  let placementPresent = false
  for (const ref of present) {
    /** Id of the present modifier. */
    const id = modifierId(ref)
    if (id === modifier.id) return false
    if (catalog.get(id)?.placement === true) placementPresent = true
  }
  return placementAllowed(modifier, placementPresent, delegated)
}

/** True when a derive may be bound: it declares no writes; `undefined` is left to existence rules. */
export function isBindableDerive(descriptor: IDescriptor | undefined): boolean {
  return descriptor === undefined || (descriptor.writes?.length ?? 0) === 0
}

/** True when a slot accepts the tag's part name; slots without `accepts` take any part. */
export function slotAccepts(declaration: ISlotDeclaration | undefined, tag: string): boolean {
  return declaration?.accepts === undefined || declaration.accepts.includes(tagSegmentName(tag))
}

/** True when a member's material category is allowed by the slot's `categories` constraint. */
export function slotAllowsCategory(
  declaration: ISlotDeclaration | undefined,
  member: IDescriptor | undefined
): boolean {
  if (declaration?.categories === undefined || member === undefined) return true
  /** Material category resolved from the member descriptor. */
  const category = materialCategoryOf(member)
  return category !== undefined && declaration.categories.includes(category)
}

/** True when a slot holding `count` members has room for one more. */
export function slotHasRoom(declaration: ISlotDeclaration | undefined, count: number): boolean {
  return declaration?.max === undefined || count < declaration.max
}

/** True when a member may go into the slot: non-interactive slots refuse interactive members. */
export function slotAllowsMember(
  declaration: ISlotDeclaration | undefined,
  member: IDescriptor | undefined
): boolean {
  if (declaration?.interactive !== false) return true
  /** Semantics of the member's definition. */
  const semantics = member?.kind === 'part' ? member.behavior?.semantics : undefined
  return !(
    (semantics?.role !== undefined && INTERACTIVE_ROLES.has(semantics.role)) ||
    (semantics?.element !== undefined && INTERACTIVE_ELEMENTS.has(semantics.element))
  )
}
