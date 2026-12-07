/**
 * End-user agent layer in the inspector: its section (the events an agent may trigger and the
 * sentence it reads), the text the inspector shows for a stored declaration, and the declaration
 * written from the typed fields.
 */
import { defineHelper } from '@migaia/part-host'
import type { INode } from '../types.ts'
import type { ISectionSpec } from './extras-section-specs.ts'

/** Prefix that marks an agent description typed as a message key (`$t`) instead of a literal. */
export const MESSAGE_PREFIX = '$t:'

/** Agent section: both fields apply on its button. */
export const AGENT_SECTION: ISectionSpec = {
  key: 'agent',
  testId: 'inspector-agent',
  title: 'agentTitle',
  hasApply: true,
  fields: [
    { field: 'agentEvents', control: 'text', label: 'agentEvents', hint: 'agentEventsPlaceholder' },
    {
      field: 'agentDescribe',
      control: 'text',
      label: 'agentDescribe',
      hint: 'agentDescribePlaceholder'
    }
  ]
}

/** Text of a stored agent description: the literal, or the message key with its prefix. */
export function describeText(describe: unknown): string {
  if (typeof describe === 'string') return describe
  if (describe === null || typeof describe !== 'object') return ''
  /** Message key of a `$t` description. */
  const key = (describe as { readonly $t?: unknown }).$t
  return typeof key === 'string' ? `${MESSAGE_PREFIX}${key}` : ''
}

/**
 * Agent layer of the typed `events` and `describe`: the events split on commas and spaces without
 * repeats, and the description as a literal or, with its prefix, a message key (a bare prefix is no
 * description); undefined while no event is typed (the layer is removed).
 */
export function agentValue(events: string, describe: string): INode['agent'] {
  /** Events in typed order, without repeats. */
  const names = new Set(events.trim().split(/[\s,]+/))
  names.delete('')
  if (names.size === 0) return undefined
  /** Trimmed description. */
  const sentence = describe.trim()
  /** Message key when the description is typed with the prefix. */
  const key = sentence.startsWith(MESSAGE_PREFIX)
    ? sentence.slice(MESSAGE_PREFIX.length).trim()
    : undefined
  // A bare prefix names no message, so it counts as no description.
  if (sentence === '' || key === '') return { events: [...names] }
  return { events: [...names], describe: key === undefined ? sentence : { $t: key } }
}

export default defineHelper({})
