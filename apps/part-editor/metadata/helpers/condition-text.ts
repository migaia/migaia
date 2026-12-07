/**
 * Text of a stored visibility condition, as the visibility section shows it and `condition-parse`
 * reads it back. Conditions with parts the text cannot express (a keyed store read, a derive with
 * params, step-only `$result`) have no text and stay with their author.
 */
import { defineHelper } from '@migaia/part-host'

/** Prefix that marks a derive read in a typed reference (`derive:flags.show`). */
export const DERIVE_PREFIX = 'derive:'

/** Form references written `$field.<name>` / `$form.<name>`. */
const FORM_REFS = ['$field', '$form'] as const

/** Binding a reference word names (`ui.open`, `derive:flags.show`, `$field.kind`), or undefined. */
export function conditionRef(word: string): Readonly<Record<string, string>> | undefined {
  /** First dot: the source ends there. */
  const dot = word.indexOf('.')
  /** Source part. */
  const source = dot < 0 ? word : word.slice(0, dot)
  /** Selected field part. */
  const select = dot < 0 ? '' : word.slice(dot + 1)
  if (source.startsWith(DERIVE_PREFIX)) {
    /** Derive id. */
    const derive = source.slice(DERIVE_PREFIX.length)
    if (derive === '') return undefined
    return select === '' ? { derive } : { derive, select }
  }
  if (select === '') return undefined
  if (FORM_REFS.includes(source as never)) return { [source]: select }
  // Other `$` sources (`$item`, `$route`) are not visibility reads; a store id is a plain word.
  return /^[\w-]+$/.test(source) ? { store: source, select } : undefined
}

/** Reference word of `binding`, or undefined when it is not a plain store, derive or form read. */
function refText(binding: Readonly<Record<string, unknown>>): string | undefined {
  /** Number of keys; a read with any other key (a store `key`, derive `params`) has no text. */
  const size = Object.keys(binding).length
  /** Selected field, when one is named. */
  const select = typeof binding.select === 'string' ? binding.select : undefined
  if (typeof binding.store === 'string' && select !== undefined && size === 2)
    return `${binding.store}.${select}`
  if (typeof binding.derive === 'string' && size === (select === undefined ? 1 : 2))
    return `${DERIVE_PREFIX}${binding.derive}${select === undefined ? '' : `.${select}`}`
  // Bounded: FORM_REFS is a 2-entry `as const` list.
  for (const ref of FORM_REFS)
    if (typeof binding[ref] === 'string' && size === 1) return `${ref}.${binding[ref]}`
  return undefined
}

/** Text of operand `value`: a literal written as JSON, or a reference word. */
function operandText(value: unknown): string | undefined {
  if (value === null || typeof value !== 'object') return JSON.stringify(value)
  return refText(value as Readonly<Record<string, unknown>>)
}

/** Text of `condition`, in parentheses when it is a join of `||` (or of `&&` under `!`). */
function grouped(condition: unknown, wrapAnd: boolean): string | undefined {
  /** Plain text. */
  const text = conditionText(condition)
  if (text === undefined) return undefined
  /** Condition fields. */
  const record = condition as Readonly<Record<string, unknown>>
  /** True when the text must stay one unit. */
  const wrap =
    '$or' in record || (wrapAnd && ('$and' in record || '$eq' in record || '$ne' in record))
  return wrap ? `(${text})` : text
}

/** Text of the parts of `$and` / `$or` joined by `op`, or undefined when one part has none. */
function joinText(parts: unknown, op: '&&' | '||'): string | undefined {
  if (!Array.isArray(parts)) return undefined
  /** Text of each part. */
  const texts = parts.map((part) => (op === '&&' ? grouped(part, false) : conditionText(part)))
  return texts.includes(undefined) ? undefined : texts.join(` ${op} `)
}

/** Text of `condition`, or undefined when the text cannot express it. */
export function conditionText(condition: unknown): string | undefined {
  if (condition === null || typeof condition !== 'object') return undefined
  /** Condition fields. */
  const record = condition as Readonly<Record<string, unknown>>
  if (Array.isArray(record.$eq) || Array.isArray(record.$ne)) {
    /** Compared operands. */
    const [left, right] = (record.$eq ?? record.$ne) as readonly unknown[]
    /** Operand texts. */
    const sides = [operandText(left), operandText(right)]
    if (sides.includes(undefined)) return undefined
    return `${sides[0]} ${'$eq' in record ? '==' : '!='} ${sides[1]}`
  }
  if ('$not' in record) {
    /** Negated text. */
    const inner = grouped(record.$not, true)
    return inner === undefined ? undefined : `!${inner}`
  }
  if ('$and' in record) return joinText(record.$and, '&&')
  if ('$or' in record) return joinText(record.$or, '||')
  return refText(record)
}

export default defineHelper({})
