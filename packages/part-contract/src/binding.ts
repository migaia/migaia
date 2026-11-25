/**
 * Value references, conditions and argument values of blueprint metadata (subscription args and
 * chains, node `when`, form bindings). Pure shapes and walkers; evaluation belongs to the host.
 */
import { isRecord } from './record.ts'

/**
 * Keys that mark a value reference. `$state` a state path, `$derive` a derive (optional `path`),
 * `$item` a template item field, `$event` the triggering event detail, `$resource` a resource
 * snapshot field, `$route` the current route, `$origin` the handler result, `$previous` the
 * previous executed chain step result, `$error` the chain failure, `$hook` a node hook result.
 * Thirteen fixed keys.
 */
export const ValueRefKey = {
  $state: '$state',
  $derive: '$derive',
  $item: '$item',
  $event: '$event',
  $resource: '$resource',
  $route: '$route',
  $origin: '$origin',
  $previous: '$previous',
  $error: '$error',
  /** A field of the request being assembled (request definitions only). */
  $request: '$request',
  /** The first argument a query library hands a callback (query blocks only). */
  $value: '$value',
  /** Every argument a query library hands a callback, as an array (query blocks only). */
  $values: '$values',
  /** The result of a hook declared on this node or an ancestor (optional `path`). */
  $hook: '$hook',
  /** A localized message reference (`<namespace>:<key>`, optional `args`). */
  $t: '$t'
} as const

/** One value reference key. */
export type ValueRefKey = keyof typeof ValueRefKey

/** A value reference; each member names its source by its single `$` key. */
export type IValueRef =
  | { readonly $state: string | IStatePathSegments }
  | { readonly $derive: string; readonly args?: IArgValue; readonly path?: string }
  | { readonly $item: string }
  | { readonly $event: string }
  | {
      readonly $resource: string
      readonly params?: Readonly<Record<string, unknown>>
      readonly path: string
    }
  | { readonly $route: string }
  | { readonly $origin: string }
  | { readonly $previous: string }
  | { readonly $error: string }
  | { readonly $request: string }
  | { readonly $value: string }
  | { readonly $values: string }
  | { readonly $hook: string; readonly path?: string }
  | { readonly $t: string; readonly args?: IArgValue }

/**
 * State path as segments joined with `.` at evaluation: strings, or references (for example
 * `['dialog', 'values', { $item: 'name' }]` inside a template item). References have no string
 * concatenation, so a row-dependent path is written this way.
 */
export type IStatePathSegments = readonly (string | IValueRef)[]

/** A JSON literal a comparison may name. */
export type IJsonLiteral = string | number | boolean | null

/**
 * Condition of `when` and boolean layer values: a reference read as a truth value, `$not`, `$and` /
 * `$or` of 2–8 conditions (short-circuit), `$eq` of a reference and a literal, or `$in` of a
 * reference and 1–16 literals. Nesting of `$not`/`$and`/`$or` is at most 4 levels and at most 16
 * leaves.
 */
export type ICondition =
  | IValueRef
  | { readonly $not: ICondition }
  | { readonly $and: readonly ICondition[] }
  | { readonly $or: readonly ICondition[] }
  | { readonly $eq: readonly [IValueRef, IJsonLiteral] }
  | { readonly $in: readonly [IValueRef, readonly IJsonLiteral[]] }

/**
 * Argument value evaluated at dispatch: a literal, a value reference, `{ $merge }` of 1–8 values
 * shallow-merged in order, or objects and arrays containing these at any depth.
 */
export type IArgValue =
  | IJsonLiteral
  | IValueRef
  | { readonly $merge: readonly IArgValue[] }
  | readonly IArgValue[]
  | { readonly [key: string]: IArgValue }

/** Upper bounds of a condition; fixed by the contract. */
export const ConditionLimit = {
  depth: 4,
  leaves: 16,
  minItems: 2,
  maxItems: 8,
  maxList: 16
} as const

/** Bounds of a `$merge` list. */
export const MERGE_MAX_ITEMS = 8

/** Keys of the logical and comparison operators; five fixed keys. */
const CONDITION_OPERATORS: ReadonlySet<string> = new Set(['$not', '$and', '$or', '$eq', '$in'])

/** Extra keys each reference kind allows besides its `$` key. */
const REF_EXTRA_KEYS: Readonly<Record<ValueRefKey, readonly string[]>> = {
  $state: [],
  $derive: ['path', 'args'],
  $item: [],
  $event: [],
  $resource: ['path', 'params'],
  $route: [],
  $origin: [],
  $previous: [],
  $error: [],
  $request: [],
  $value: [],
  $values: [],
  $hook: ['path'],
  $t: ['args']
}

/** The single reference key of a value, or undefined when the value is not a reference. */
export function valueRefKey(value: unknown): ValueRefKey | undefined {
  if (!isRecord(value)) return undefined
  /** Reference key found so far. */
  let found: ValueRefKey | undefined
  for (const key of Object.keys(value)) {
    if (Object.hasOwn(ValueRefKey, key)) {
      if (found !== undefined) return undefined
      found = key as ValueRefKey
    }
  }
  if (found === undefined) return undefined
  if (typeof value[found] !== 'string' && !(found === '$state' && isPathSegments(value[found])))
    return undefined
  for (const key of Object.keys(value))
    if (key !== found && !REF_EXTRA_KEYS[found].includes(key)) return undefined
  if (found === '$resource' && typeof value.path !== 'string') return undefined
  if (found === '$resource' && value.params !== undefined && !isRecord(value.params))
    return undefined
  return found
}

/** True for a non-empty segment list of non-empty strings and value references. */
function isPathSegments(value: unknown): value is IStatePathSegments {
  if (!Array.isArray(value) || value.length === 0) return false
  for (const segment of value)
    if (!(typeof segment === 'string' && segment !== '') && valueRefKey(segment) === undefined)
      return false
  return true
}

/** True for a value reference of any of the nine kinds; never throws. */
export function isValueRef(value: unknown): value is IValueRef {
  return valueRefKey(value) !== undefined
}

/**
 * Dot path a reference reads on its source: the state path, item field, event/route/result/error
 * path, the resource snapshot path, or the derive `path` (`''` without one).
 */
export function valueRefPath(ref: IValueRef): string {
  /** Record view of the reference. */
  const record = ref as unknown as Record<string, unknown>
  /** Kind key of the reference. */
  const key = valueRefKey(ref)
  if (key === '$derive' || key === '$hook')
    return typeof record.path === 'string' ? record.path : ''
  if (key === '$resource') return String(record.path)
  // A segment path is known only up to its first reference; references read as `*`.
  if (key === '$state' && Array.isArray(record.$state))
    return (record.$state as readonly unknown[])
      .map((segment) => (typeof segment === 'string' ? segment : '*'))
      .join('.')
  return key === undefined ? '' : String(record[key])
}

/** True for a JSON literal allowed in comparisons. */
function isJsonLiteral(value: unknown): value is IJsonLiteral {
  return (
    value === null ||
    typeof value === 'string' ||
    typeof value === 'boolean' ||
    (typeof value === 'number' && Number.isFinite(value))
  )
}

/** Mutable leaf counter of one condition shape check. */
type IConditionWalk = { leaves: number }

/** True when a comparison operand pair is `[reference, literal]` or `[reference, literals]`. */
function isComparison(operator: string, operands: unknown): boolean {
  if (!Array.isArray(operands) || operands.length !== 2 || !isValueRef(operands[0])) return false
  if (operator === '$eq') return isJsonLiteral(operands[1])
  /** Literal list of `$in`. */
  const list = operands[1]
  return (
    Array.isArray(list) &&
    list.length >= 1 &&
    list.length <= ConditionLimit.maxList &&
    list.every(isJsonLiteral)
  )
}

/**
 * Shape check of one condition node at a nesting depth; counts leaves on the walk. Recursion is
 * bounded by the depth limit, so the work is linear in the condition size.
 */
function conditionShapeOk(value: unknown, depth: number, walk: IConditionWalk): boolean {
  if (isValueRef(value)) {
    walk.leaves += 1
    return walk.leaves <= ConditionLimit.leaves
  }
  if (!isRecord(value)) return false
  /** Keys of the operator object. */
  const keys = Object.keys(value)
  if (keys.length !== 1 || !CONDITION_OPERATORS.has(keys[0] as string)) return false
  /** Operator name. */
  const operator = keys[0] as string
  /** Operand of the operator. */
  const operand = value[operator]
  if (operator === '$eq' || operator === '$in') {
    walk.leaves += 1
    return walk.leaves <= ConditionLimit.leaves && isComparison(operator, operand)
  }
  if (depth >= ConditionLimit.depth) return false
  if (operator === '$not') return conditionShapeOk(operand, depth + 1, walk)
  if (
    !Array.isArray(operand) ||
    operand.length < ConditionLimit.minItems ||
    operand.length > ConditionLimit.maxItems
  )
    return false
  for (const item of operand) if (!conditionShapeOk(item, depth + 1, walk)) return false
  return true
}

/** True for a well-formed condition within the depth and leaf limits; never throws. */
export function isCondition(value: unknown): value is ICondition {
  return conditionShapeOk(value, 0, { leaves: 0 })
}

/**
 * True when a value is an operator object of a condition (single `$not`/`$and`/`$or`/`$eq`/`$in`
 * key).
 */
export function isConditionOperator(value: unknown): boolean {
  if (!isRecord(value)) return false
  /** Keys of the object. */
  const keys = Object.keys(value)
  return keys.length === 1 && CONDITION_OPERATORS.has(keys[0] as string)
}

/** One reference found inside a condition or an argument value, with its JSON Pointer. */
export type ILocatedRef = { readonly ref: IValueRef; readonly path: string }

/** Escapes one JSON Pointer token (RFC 6901). */
export function pointerToken(key: string | number): string {
  return String(key).replace(/~/g, '~0').replace(/\//g, '~1')
}

/** Appends condition leaves under `path` to `out`; recursion bounded by the condition depth. */
function collectConditionLeaves(value: unknown, path: string, out: ILocatedRef[]): void {
  if (isValueRef(value)) {
    out.push({ ref: value, path })
    return
  }
  if (!isRecord(value)) return
  for (const [operator, operand] of Object.entries(value)) {
    /** Pointer of the operand. */
    const base = `${path}/${pointerToken(operator)}`
    if (operator === '$not') collectConditionLeaves(operand, base, out)
    else if ((operator === '$eq' || operator === '$in') && Array.isArray(operand)) {
      if (isValueRef(operand[0])) out.push({ ref: operand[0], path: `${base}/0` })
    } else if (Array.isArray(operand))
      operand.forEach((item, index) => collectConditionLeaves(item, `${base}/${index}`, out))
  }
}

/** Leaf references of a condition with their JSON Pointers under `path`, in order. */
export function conditionLeaves(condition: unknown, path: string): readonly ILocatedRef[] {
  /** Collected leaves. */
  const out: ILocatedRef[] = []
  collectConditionLeaves(condition, path, out)
  return out
}

/** Leaf references of a condition in order of appearance; comparisons list their reference. */
export function conditionRefs(condition: ICondition): readonly IValueRef[] {
  return conditionLeaves(condition, '').map((leaf) => leaf.ref)
}

/**
 * Appends the references inside an argument value to `out`. Objects, arrays and `$merge` lists are
 * walked at any depth; each value is visited once.
 */
function collectArgRefs(value: unknown, path: string, out: ILocatedRef[]): void {
  if (isValueRef(value)) {
    out.push({ ref: value, path })
    // A derive or message reference's own args are evaluated where it is read, so their references count too.
    /** Kind key of the matched reference. */
    const key = valueRefKey(value)
    if (key === '$derive' || key === '$t')
      collectArgRefs((value as { readonly args?: unknown }).args, `${path}/args`, out)
    return
  }
  if (Array.isArray(value)) {
    value.forEach((item, index) => collectArgRefs(item, `${path}/${index}`, out))
    return
  }
  if (!isRecord(value)) return
  for (const [key, child] of Object.entries(value))
    collectArgRefs(child, `${path}/${pointerToken(key)}`, out)
}

/** References inside an argument value with their JSON Pointers under `path`. */
export function argRefs(value: unknown, path: string): readonly ILocatedRef[] {
  /** Collected references. */
  const out: ILocatedRef[] = []
  collectArgRefs(value, path, out)
  return out
}
