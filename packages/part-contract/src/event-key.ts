import { isDescriptorId } from './descriptor-id.ts'
import { HOOK_EVENT_PREFIX } from './hooks.ts'
import type { IChainStep, IEventSubscription, IModifierRef } from './types.ts'

/**
 * Key segments that set a native listener option or `native` instead of naming a modifier. The set
 * has a fixed size of four, so membership checks are constant time.
 */
const OPTION_SEGMENTS: ReadonlySet<string> = new Set(['once', 'capture', 'passive', 'native'])
/** Grammar of one modifier segment in a shorthand key: a name with an optional `@major`. */
const MODIFIER_SEGMENT = /^[A-Za-z0-9_-]+(@\d+)?$/
/** Major used when a shorthand segment omits `@major`. */
const DEFAULT_MAJOR = '@1'

/** One subscription of an events record, normalized from its key. */
export type IEventEntry = {
  /** The record key as authored, for example `click.once.outside`; dispatch uses it. */
  readonly key: string
  /** The event name, the key's first segment. */
  readonly name: string
  /** Subscription with key options merged and key modifiers placed before explicit ones. */
  readonly subscription: IEventSubscription
}

/**
 * Splits a key into the event name and its shorthand segments. Event names contain no dots, except
 * hook events `hook:<as>.<event>`, whose name spans the first two segments.
 */
function splitKey(key: string): { readonly name: string; readonly segments: readonly string[] } {
  /** Dot-separated parts. */
  const parts = key.split('.')
  /** Number of leading parts forming the name. */
  const nameParts = key.startsWith(HOOK_EVENT_PREFIX) && parts.length > 1 ? 2 : 1
  return { name: parts.slice(0, nameParts).join('.'), segments: parts.slice(nameParts) }
}

/**
 * Event name of an events record key: its first dot-separated segment (`click.once` → `click`), or
 * the first two for a hook event (`hook:timer.tick.once` → `hook:timer.tick`).
 */
export function eventNameOf(key: string): string {
  return splitKey(key).name
}

/** Expands a shorthand modifier segment to a full id. */
function segmentId(segment: string): string {
  return segment.includes('@') ? segment : `${segment}${DEFAULT_MAJOR}`
}

/**
 * Returns the problem with a shorthand key, or `undefined` when it is well formed: every segment
 * after the name is an option word or a modifier name with an optional `@major`.
 */
export function eventKeyProblem(key: string): string | undefined {
  /** Name and segments. */
  const { name, segments } = splitKey(key)
  if (name === '') return key
  for (const segment of segments)
    if (!OPTION_SEGMENTS.has(segment) && !MODIFIER_SEGMENT.test(segment)) return segment
  return undefined
}

/** True when a modifier reference has a valid `name@major` id. */
export function isModifierRef(value: unknown): value is IModifierRef {
  if (typeof value === 'string') return isDescriptorId(value)
  return (
    typeof value === 'object' &&
    value !== null &&
    typeof (value as { id?: unknown }).id === 'string' &&
    isDescriptorId((value as { id: string }).id)
  )
}

/** Id of a modifier reference. */
export function modifierId(ref: IModifierRef): string {
  return typeof ref === 'string' ? ref : ref.id
}

/** Arguments of a modifier reference; the string form has none. */
export function modifierArgs(ref: IModifierRef): unknown {
  return typeof ref === 'string' ? undefined : ref.args
}

/** Normalizes one events record entry: options from the key are OR-ed with the authored fields. */
export function normalizeEventEntry(key: string, subscription: IEventSubscription): IEventEntry {
  /** Name and segments of the key. */
  const { name, segments } = splitKey(key)
  if (segments.length === 0) return { key, name, subscription }
  /** Modifier refs written in the key, in key order. */
  const keyModifiers: IModifierRef[] = []
  /** Options written in the key. */
  const options: Record<string, true> = {}
  for (const segment of segments)
    if (OPTION_SEGMENTS.has(segment)) options[segment] = true
    else keyModifiers.push(segmentId(segment))
  return {
    key,
    name,
    subscription: {
      ...subscription,
      ...options,
      modifiers: [...keyModifiers, ...(subscription.modifiers ?? [])]
    }
  }
}

/**
 * Catch steps of a subscription as a list, in run order: none, the single step, or the authored
 * list. Values that are neither a record nor an array give no steps; shape checks report them
 * (`events.chain`).
 */
export function catchSteps(subscription: IEventSubscription): readonly IChainStep[] {
  /** The authored catch value. */
  const value: unknown = subscription.catch
  if (Array.isArray(value)) return value as readonly IChainStep[]
  return typeof value === 'object' && value !== null ? [value as IChainStep] : []
}

/**
 * Catch steps with their location suffix (`catch` for a single step, `catch/<index>` for a list
 * item, joined with `separator`), in run order; for issue and reference paths.
 */
export function catchEntries(
  subscription: IEventSubscription,
  separator = '/'
): readonly { readonly step: IChainStep; readonly suffix: string }[] {
  /** The authored catch value. */
  const value: unknown = subscription.catch
  if (!Array.isArray(value))
    return catchSteps(subscription).map((step) => ({ step, suffix: 'catch' }))
  /** Located steps; items that are not records are skipped (shape checks report them). */
  const located: { readonly step: IChainStep; readonly suffix: string }[] = []
  for (let index = 0; index < value.length; index += 1) {
    /** Item as written. */
    const step: unknown = value[index]
    if (typeof step === 'object' && step !== null)
      located.push({ step: step as IChainStep, suffix: `catch${separator}${index}` })
  }
  return located
}

/** Normalized entries of an events record in authored key order. */
export function eventEntries(
  events: Readonly<Record<string, IEventSubscription>> | undefined
): readonly IEventEntry[] {
  /** Entries in key order. */
  const entries: IEventEntry[] = []
  for (const [key, subscription] of Object.entries(events ?? {}))
    entries.push(normalizeEventEntry(key, subscription))
  return entries
}
