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

export default defineHelper({})
