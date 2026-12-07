/**
 * Reads a visibility condition typed as text: `ui.open`, `derive:flags.show`, `$field.kind` and
 * `$form.canSubmit` read values; `==` / `!=` compare with a value or a quoted text; `!`, `&&`, `||`
 * and parentheses combine them, `&&` binding tighter than `||`.
 */
import { defineHelper } from '@migaia/part-host'
import { conditionRef } from './condition-text.ts'

/** One token: an operator, a parenthesis, a quoted text, or a word (a reference or a value). */
const TOKEN = /\s*(&&|\|\||==|!=|[!()]|"[^"]*"|'[^']*'|[\w$:.-]+)/y

/** Number literal. */
const NUMBER = /^-?\d+(?:\.\d+)?$/

/** Tokens being read and the position of the next one; `failed` once the text is not a condition. */
type ICursor = { readonly tokens: readonly string[]; at: number; failed: boolean }

/** Tokens of `text`, or undefined when some part is not a token. */
function tokenize(text: string): string[] | undefined {
  /** Tokens read so far. */
  const tokens: string[] = []
  TOKEN.lastIndex = 0
  while (TOKEN.lastIndex < text.trimEnd().length) {
    /** Next token. */
    const match = TOKEN.exec(text)
    if (match === null) return undefined
    tokens.push(match[1] as string)
  }
  return tokens
}

/** Value of literal `token`, or `token` itself when it is a reference. */
function operand(token: string | undefined, cursor: ICursor): unknown {
  if (token === undefined || /^(?:&&|\|\||==|!=|[!()])$/.test(token)) {
    cursor.failed = true
    return null
  }
  if (token === 'true' || token === 'false') return token === 'true'
  if (token === 'null') return null
  if (NUMBER.test(token)) return Number(token)
  if (/^["']/.test(token)) return token.slice(1, -1)
  /** Reference the word names. */
  const ref = conditionRef(token)
  if (ref === undefined) cursor.failed = true
  return ref ?? null
}

/** True when `value` came from a reference rather than a literal. */
function isRef(value: unknown): boolean {
  return value !== null && typeof value === 'object'
}

/** A reference, or a comparison of two operands. */
function comparison(cursor: ICursor): unknown {
  /** Left side. */
  const left = operand(cursor.tokens[cursor.at++], cursor)
  /** Operator, when one follows. */
  const op = cursor.tokens[cursor.at]
  if (op !== '==' && op !== '!=') {
    if (!isRef(left)) cursor.failed = true
    return left
  }
  cursor.at++
  /** Right side. */
  const right = operand(cursor.tokens[cursor.at++], cursor)
  return op === '==' ? { $eq: [left, right] } : { $ne: [left, right] }
}

/** A negation, a parenthesised condition, or a comparison. */
function unary(cursor: ICursor): unknown {
  if (cursor.tokens[cursor.at] === '!') {
    cursor.at++
    return { $not: unary(cursor) }
  }
  if (cursor.tokens[cursor.at] !== '(') return comparison(cursor)
  cursor.at++
  /** Inner condition. */
  const inner = joined(cursor, '||')
  if (cursor.tokens[cursor.at++] !== ')') cursor.failed = true
  return inner
}

/** Conditions joined by `op` (`||` over `&&` over single conditions). */
function joined(cursor: ICursor, op: '&&' | '||'): unknown {
  /** Joined conditions. */
  const parts = [op === '||' ? joined(cursor, '&&') : unary(cursor)]
  while (!cursor.failed && cursor.tokens[cursor.at] === op) {
    cursor.at++
    parts.push(op === '||' ? joined(cursor, '&&') : unary(cursor))
  }
  if (parts.length === 1) return parts[0]
  return op === '||' ? { $or: parts } : { $and: parts }
}

/** Condition typed as `text`, or undefined when the text is not a condition. */
export function parseCondition(text: string): unknown {
  /** Tokens of the text. */
  const tokens = tokenize(text)
  if (tokens === undefined || tokens.length === 0) return undefined
  /** Reading position. */
  const cursor: ICursor = { tokens, at: 0, failed: false }
  /** Condition read. */
  const condition = joined(cursor, '||')
  return cursor.failed || cursor.at !== tokens.length ? undefined : condition
}

export default defineHelper({})
