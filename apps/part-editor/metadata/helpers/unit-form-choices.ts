/** Options of the Data tab row form's choice select, per list kind. */
import { defineHelper } from '@migaia/part-host'
import {
  ERROR_SEVERITIES,
  HOOK_VALUE_TYPES,
  isHookFormKind,
  MODEL_FIELD_TYPES,
  type IUnitFormKind
} from './unit-form-kinds.ts'

/** One option of a row's choice select. */
export type IUnitFormChoice = { readonly value: string; readonly label: string }

/** Choice options of a `kind` row: field types, project stores or severities. */
export function unitFormChoices(
  kind: IUnitFormKind,
  storeIds: readonly string[]
): readonly IUnitFormChoice[] {
  /** Values offered, before labelling. */
  if (kind === 'flow') return []
  const values = isHookFormKind(kind)
    ? HOOK_VALUE_TYPES
    : kind === 'model'
      ? MODEL_FIELD_TYPES
      : kind === 'context'
        ? storeIds
        : ERROR_SEVERITIES
  return values.map((value) => ({ value, label: value }))
}

export default defineHelper({})
