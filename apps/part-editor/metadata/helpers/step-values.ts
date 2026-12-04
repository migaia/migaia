/**
 * Step argument values as the inspector controls send and show them: the value a control's raw
 * input writes for an argument kind, the text an input shows for a stored value, and a step kept
 * typed after its discriminant argument was cleared.
 */
import { defineHelper, type IStepArgSpec, type IStepType } from '@migaia/part-host'
import { stepTypeOf, type IStepRecord } from '@migaia/part-plugin-studio'

/** Select value standing for "argument not set"; a select item cannot carry an empty value. */
export const ARG_NONE = '__none__'

/** Argument kinds edited by a select, whose raw input is the chosen value. */
const SELECT_KINDS: ReadonlySet<string> = new Set([
  'effect',
  'resource',
  'store',
  'store-path',
  'enum'
] satisfies IStepArgSpec['kind'][])

/** Plain text value; blank deletes. */
function parseText(raw: string): unknown {
  /** Input without surrounding blanks. */
  const text = raw.trim()
  return text.length === 0 ? undefined : text
}

/** Number value; blank or not a number deletes. */
function parseNumber(raw: string): unknown {
  /** Parsed number. */
  const value = Number(raw)
  return raw.trim().length === 0 || Number.isNaN(value) ? undefined : value
}

/** Parsed JSON, else the raw text; blank deletes. */
function parseLooseJson(raw: string): unknown {
  /** Input without surrounding blanks. */
  const text = raw.trim()
  if (text.length === 0) return undefined
  try {
    return JSON.parse(text) as unknown
  } catch {
    // Not JSON: the text itself is the value.
    return text
  }
}

/** Value an argument of `kind` takes from a control's raw input; undefined deletes it. */
export function argValue(kind: string, raw: unknown): unknown {
  if (kind === 'boolean') return raw === true ? true : undefined
  if (typeof raw !== 'string') return undefined
  if (SELECT_KINDS.has(kind)) return raw === ARG_NONE || raw === '' ? undefined : raw
  if (kind === 'number') return parseNumber(raw)
  if (kind === 'string' || kind === 'route') return parseText(raw)
  return parseLooseJson(raw)
}

/** Text an input shows for a stored value. */
export function looseJsonText(value: unknown): string {
  if (value === undefined) return ''
  return typeof value === 'string' ? value : (JSON.stringify(value) ?? '')
}

/**
 * `next` with the discriminant of `type` kept: a step whose type argument was cleared would match
 * no form, so the type stays as an empty value.
 */
export function keepStepType(type: IStepType | undefined, next: IStepRecord): IStepRecord {
  if (type === undefined || stepTypeOf(next) !== undefined) return next
  return { [type]: '', ...next }
}

export default defineHelper({})
