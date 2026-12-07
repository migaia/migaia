/**
 * Visibility layer written by the inspector: a store or derive field binding, while conditions it
 * cannot show are left to their author.
 */
import { defineHelper } from '@migaia/part-host'
import type { IBinding, INode } from '../types.ts'
import { parseCondition } from './condition-parse.ts'
import { conditionText, DERIVE_PREFIX } from './condition-text.ts'
import { fieldText, type IExtrasFields } from './extras-fields.ts'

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

/** True when the typed condition of `fields` is not blank and is not a condition. */
export function whenExprInvalid(fields: IExtrasFields): boolean {
  /** Typed condition. */
  const typed = fieldText(fields, 'whenExpr')
  return typed !== '' && parseCondition(typed) === undefined
}

/**
 * Visibility condition from the shown fields. A typed condition wins; otherwise the store and field
 * bind one value. Blank fields remove a condition the inspector shows, and keep one it cannot show
 * (a keyed store read, a derive with params), which only its author edits.
 */
export function whenValue(fields: IExtrasFields, node: INode): unknown {
  /** Typed condition. */
  const typedCondition = fieldText(fields, 'whenExpr')
  if (typedCondition !== '') return parseCondition(typedCondition) ?? node.when
  /** Binding typed into the store and field. */
  const typed = typedBinding(fieldText(fields, 'whenStore'), fieldText(fields, 'whenField'))
  if (typed !== undefined || node.when === undefined || isShownCondition(node.when)) return typed
  return conditionText(node.when) === undefined ? node.when : undefined
}

export default defineHelper({})
