/**
 * Type shapes of the data a page can bind to: what a store holds, what a derive returns, what a
 * resource operation yields and what a model field carries. The scanner reads them from source
 * without running the TypeScript compiler; the binding picker, the template editor and the column
 * and form generators read them here. Runtime-neutral: no Node, DOM or Store dependency.
 */
import type { IPropSpec } from './define.ts'

/**
 * The shape of one value, by `kind`:
 *
 * - `string`, `number`, `boolean`: a primitive value;
 * - `unknown`: a value the scanner could not type;
 * - `union`: a literal type or a union of literal types, kept as written (`'new' | 'paid'`);
 * - `array`: a list of one item shape;
 * - `object`: named fields, each with its own shape; `name` is the type alias it was declared with,
 *   when it had one.
 */
export type ITypeShape =
  | { readonly kind: 'string' | 'number' | 'boolean' | 'unknown' }
  | { readonly kind: 'union'; readonly text: string }
  | { readonly kind: 'array'; readonly item: ITypeShape }
  | {
      readonly kind: 'object'
      readonly fields: Readonly<Record<string, ITypeShape>>
      readonly name?: string
    }

/** Shape of a value the scanner could not type. */
export const UNKNOWN_SHAPE: ITypeShape = { kind: 'unknown' }

/** Label of an unnamed object shape. */
const OBJECT_LABEL = '{…}'

/**
 * Type label shown next to a source: the primitive name, the literal union as written, `<item>[]`
 * for an array (the item's alias name when it has one) and `{…}` for an unnamed object.
 */
export function typeLabel(shape: ITypeShape): string {
  if (shape.kind === 'union') return shape.text
  if (shape.kind === 'array') return `${typeLabel(shape.item)}[]`
  if (shape.kind === 'object') return shape.name ?? OBJECT_LABEL
  return shape.kind
}

/** Item shape of an array shape, or undefined when `shape` is not an array. */
export function arrayItemShape(shape: ITypeShape | undefined): ITypeShape | undefined {
  return shape?.kind === 'array' ? shape.item : undefined
}

/**
 * Shape found by following the dot-separated field path `path` into `shape`; an empty path is the
 * shape itself, and a missing field is `unknown`.
 */
export function shapeAtPath(shape: ITypeShape, path: string): ITypeShape {
  /** Shape reached so far. */
  let current = shape
  for (const segment of path === '' ? [] : path.split('.')) {
    if (current.kind !== 'object') return UNKNOWN_SHAPE
    current = current.fields[segment] ?? UNKNOWN_SHAPE
  }
  return current
}

/** True when `shape` is a single value (primitive, literal union or unknown), not a list or object. */
export function isScalarShape(shape: ITypeShape): boolean {
  return shape.kind !== 'array' && shape.kind !== 'object'
}

/** Declared base type of a prop spec (`string`, `array`, `enum`, ...). */
export function propBaseType(spec: IPropSpec): string {
  return typeof spec === 'string' ? spec : spec.type
}

/**
 * True when a value of shape `shape` can fill a prop declared as `spec`. A `string` or `enum` prop
 * takes strings, numbers and literal unions; `number` and `boolean` props take their own kind; list
 * props take arrays; object props take objects; `any`, `resource` and `columns` props take
 * anything. An `unknown` shape fills any prop, since the scanner cannot prove it wrong.
 */
export function shapeFillsProp(shape: ITypeShape, spec: IPropSpec | undefined): boolean {
  if (spec === undefined || shape.kind === 'unknown') return true
  /** Declared base type of the prop. */
  const base = propBaseType(spec)
  if (base === 'string' || base === 'enum')
    return shape.kind === 'string' || shape.kind === 'number' || shape.kind === 'union'
  if (base === 'number' || base === 'boolean') return shape.kind === base
  if (base === 'array' || base === 'arrayOf') return shape.kind === 'array'
  if (base === 'object' || base === 'shape' || base === 'model') return shape.kind === 'object'
  return true
}
