/**
 * Event rows and event adder options of the selected node: which events show a chain row and which
 * events the adder still offers.
 */
import { defineHelper, STANDARD_DOM_EVENTS } from '@migaia/part-host'

/**
 * Events that get a chain row, in order and without repeats: the part's declared events, the events
 * already handled on the node, then the events added through the event adder for `nodeId`
 * (`<nodeId>:<event>` keys).
 */
export function handledEvents(
  partEvents: readonly string[],
  on: Readonly<Record<string, unknown>> | undefined,
  nodeId: string,
  added: readonly string[]
): string[] {
  /** Events in row order. */
  const events = new Set(partEvents)
  for (const event of Object.keys(on ?? {})) events.add(event)
  /** Key prefix of the node's added events. */
  const prefix = `${nodeId}:`
  for (const key of added) if (key.startsWith(prefix)) events.add(key.slice(prefix.length))
  return [...events]
}

/** Events the event adder offers: the part's events and the standard DOM events without a row. */
export function addableEvents(partEvents: readonly string[], rows: readonly string[]): string[] {
  /** Events that already have a row. */
  const taken = new Set(rows)
  /** Offered events in order, without repeats. */
  const offered = new Set<string>()
  for (const event of partEvents) if (!taken.has(event)) offered.add(event)
  for (const event of STANDARD_DOM_EVENTS) if (!taken.has(event)) offered.add(event)
  return [...offered]
}

/**
 * Message key of the name of each DOM event the adder labels; an event without an entry is shown by
 * its id. Keys are written out so the messages check sees them used.
 */
const EVENT_NAME_KEYS: Readonly<Record<string, string>> = {
  click: 'event_click',
  dblclick: 'event_dblclick',
  contextmenu: 'event_contextmenu',
  keydown: 'event_keydown',
  keyup: 'event_keyup',
  focus: 'event_focus',
  blur: 'event_blur',
  input: 'event_input',
  change: 'event_change',
  submit: 'event_submit',
  pointerdown: 'event_pointerdown',
  pointerup: 'event_pointerup',
  pointerenter: 'event_pointerenter',
  pointerleave: 'event_pointerleave',
  resize: 'event_resize'
}

/** One event adder option: the event id and its label. */
export type IEventOption = { readonly value: string; readonly label: string }

/**
 * Event adder options of `events`: a known DOM event is labelled with its name and id, any other
 * event (a part event) with its id.
 */
export function eventOptions(
  events: readonly string[],
  catalog: Readonly<Record<string, string>>
): IEventOption[] {
  return events.map((event) => {
    /** Message key of a known DOM event's name. */
    const key = Object.hasOwn(EVENT_NAME_KEYS, event) ? EVENT_NAME_KEYS[event] : undefined
    /** Name of a known DOM event. */
    const known = key === undefined ? undefined : catalog[key]
    return { value: event, label: known === undefined ? event : `${known} · ${event}` }
  })
}

export default defineHelper({})
