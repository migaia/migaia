/**
 * Visibility layer written by the inspector: a store or derive field binding, while conditions it
 * cannot show are left to their author.
 */
import { defineHelper } from '@migaia/part-host'
import type { IBinding, INode } from '../types.ts'
import { DERIVE_PREFIX } from './extras-fields.ts'

/** Binding typed as a source and a field; undefined while either is blank. */
function typedBinding(source: string, select: string): IBinding | undefined {
  if (source === '' || select === '') return undefined
  return source.startsWith(DERIVE_PREFIX)
    ? { derive: source.slice(DERIVE_PREFIX.length), select }
    : { store: source, select }
}

/** True when `when` is a store or derive binding, the only condition the inspector shows. */
function isShownCondition(when: unknown): boolean {
  if (when === null || typeof when !== 'object') return false
  /** Condition fields. */
  const record = when as Readonly<Record<string, unknown>>
  return typeof record.store === 'string' || typeof record.derive === 'string'
}

/**
 * Visibility condition typed as `source` and `select`. Blank fields remove a condition the
 * inspector shows, and keep one it cannot show (`$eq`, `$and`, a form field), which only its author
 * edits.
 */
export function whenValue(source: string, select: string, node: INode): unknown {
  /** Binding typed into the fields. */
  const typed = typedBinding(source, select)
  if (typed !== undefined || node.when === undefined || isShownCondition(node.when)) return typed
  return node.when
}

export default defineHelper({})
