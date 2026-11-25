import { isRecord } from './record.ts'
import type { IJsonSchema } from './types.ts'

/**
 * First mismatch between a value and a JSON Schema: `path` is the dot-separated path of the value
 * that failed, relative to the checked value (`''` for the value itself).
 */
export type IJsonMismatch = { readonly path: string }

/** Joins a parent path and a key with a dot; the root path is empty. */
function join(path: string, key: string | number): string {
  return path === '' ? String(key) : `${path}.${key}`
}

/** True when a value has the JSON Schema `type` name. */
function hasType(value: unknown, type: string): boolean {
  switch (type) {
    case 'string':
      return typeof value === 'string'
    case 'number':
      return typeof value === 'number' && Number.isFinite(value)
    case 'integer':
      return Number.isInteger(value)
    case 'boolean':
      return typeof value === 'boolean'
    case 'null':
      return value === null
    case 'array':
      return Array.isArray(value)
    case 'object':
      return isRecord(value)
    default:
      return true
  }
}

/** Checks `type`, `enum` and `const`. */
function checkScalar(schema: IJsonSchema, value: unknown): boolean {
  /** Declared type or list of types. */
  const type = schema.type
  if (typeof type === 'string' && !hasType(value, type)) return false
  if (Array.isArray(type) && !type.some((name) => hasType(value, name as string))) return false
  if (Array.isArray(schema.enum) && !schema.enum.includes(value)) return false
  if ('const' in schema && schema.const !== value) return false
  return true
}

/** Checks numeric bounds. */
function checkBounds(schema: IJsonSchema, value: unknown): boolean {
  if (typeof value !== 'number') return true
  if (typeof schema.minimum === 'number' && value < schema.minimum) return false
  if (typeof schema.maximum === 'number' && value > schema.maximum) return false
  return true
}

/**
 * Compiled `pattern` expressions by source text, compiled once with the `u` flag. The number of
 * entries is bounded by the distinct patterns written in schemas, not by checked values.
 */
const PATTERNS = new Map<string, RegExp>()

/** Compiled form of a `pattern` keyword. */
function patternOf(source: string): RegExp {
  /** Cached expression. */
  let pattern = PATTERNS.get(source)
  if (pattern === undefined) {
    pattern = new RegExp(source, 'u')
    PATTERNS.set(source, pattern)
  }
  return pattern
}

/** Number of Unicode code points of a string; one pass. */
function codePointLength(text: string): number {
  /** Counted code points. */
  let count = 0
  for (const _ of text) count += 1
  return count
}

/** Checks `minLength`, `maxLength` (code points) and `pattern` (ECMAScript, `u` flag). */
function checkString(schema: IJsonSchema, value: unknown): boolean {
  if (typeof value !== 'string') return true
  if (typeof schema.minLength === 'number' || typeof schema.maxLength === 'number') {
    /** Length in code points, as JSON Schema counts it. */
    const length = codePointLength(value)
    if (typeof schema.minLength === 'number' && length < schema.minLength) return false
    if (typeof schema.maxLength === 'number' && length > schema.maxLength) return false
  }
  return typeof schema.pattern !== 'string' || patternOf(schema.pattern).test(value)
}

/** Checks array length and items; returns the first mismatch. */
function checkArray(schema: IJsonSchema, value: unknown, path: string): IJsonMismatch | undefined {
  if (!Array.isArray(value)) return undefined
  if (typeof schema.minItems === 'number' && value.length < schema.minItems) return { path }
  if (typeof schema.maxItems === 'number' && value.length > schema.maxItems) return { path }
  if (!isRecord(schema.items)) return undefined
  for (let position = 0; position < value.length; position += 1) {
    /** Mismatch of one item. */
    const mismatch = checkJsonValue(schema.items, value[position], join(path, position))
    if (mismatch !== undefined) return mismatch
  }
  return undefined
}

/** Schema an object key must satisfy: its `properties` entry, a matching pattern, or `additional`. */
function keySchema(schema: IJsonSchema, key: string): IJsonSchema | false | undefined {
  /** Declared properties. */
  const properties = isRecord(schema.properties) ? schema.properties : {}
  if (Object.hasOwn(properties, key) && isRecord(properties[key]))
    return properties[key] as IJsonSchema
  if (isRecord(schema.patternProperties))
    for (const [pattern, child] of Object.entries(schema.patternProperties))
      if (new RegExp(pattern).test(key) && isRecord(child)) return child
  if (schema.additionalProperties === false) return false
  return isRecord(schema.additionalProperties) ? schema.additionalProperties : undefined
}

/** Checks required keys and every present key; returns the first mismatch. */
function checkObject(schema: IJsonSchema, value: unknown, path: string): IJsonMismatch | undefined {
  if (!isRecord(value)) return undefined
  if (Array.isArray(schema.required))
    for (const key of schema.required as string[])
      if (value[key] === undefined) return { path: join(path, key) }
  for (const [key, child] of Object.entries(value)) {
    /** Schema of this key. */
    const childSchema = keySchema(schema, key)
    if (childSchema === false) return { path: join(path, key) }
    if (childSchema === undefined) continue
    /** Mismatch inside the key's value. */
    const mismatch = checkJsonValue(childSchema, child, join(path, key))
    if (mismatch !== undefined) return mismatch
  }
  return undefined
}

/** True when the value matches at least one of the alternatives. */
function matchesAny(alternatives: unknown, value: unknown): boolean {
  if (!Array.isArray(alternatives)) return true
  return alternatives.some(
    (alternative) => isRecord(alternative) && checkJsonValue(alternative, value, '') === undefined
  )
}

/**
 * Checks a value against the JSON Schema subset the part platform writes in catalogs: `type`,
 * `enum`, `const`, `minimum`, `maximum`, `minLength`, `maxLength` (code points), `pattern` (`u`
 * flag), `minItems`, `maxItems`, `items`, `properties`, `required`, `patternProperties`,
 * `additionalProperties`, `anyOf` and `oneOf` (both read as "at least one matches"). Other keywords
 * (including annotations such as `x-secret`) are ignored. Each value is visited once per schema
 * node, so the work is linear in the value size for one schema.
 */
export function checkJsonValue(
  schema: IJsonSchema,
  value: unknown,
  path = ''
): IJsonMismatch | undefined {
  if (!checkScalar(schema, value) || !checkBounds(schema, value) || !checkString(schema, value))
    return { path }
  if (!matchesAny(schema.anyOf, value) || !matchesAny(schema.oneOf, value)) return { path }
  return checkArray(schema, value, path) ?? checkObject(schema, value, path)
}
