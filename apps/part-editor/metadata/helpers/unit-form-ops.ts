/** Edits one entry of a unit config through the Data tab row form, keeping entry order. */
import { defineHelper } from '@migaia/part-host'
import {
  UNIT_FORM_COLUMNS,
  UNIT_FORM_ENTRIES,
  isHookFormKind,
  type IUnitFormField,
  type IUnitFormKind
} from './unit-form-kinds.ts'
import { unitFormEntries } from './unit-form-entries.ts'
import { UNIT_FORM_NEW_ENTRY, unitFormFreeName } from './unit-form-new.ts'
import { storedColumnValue } from './unit-form-values.ts'
import { followStepRefs, removesFlowStart } from './unit-form-flow-refs.ts'

/** One row form edit: add an entry, remove or rename one, or set one column of one. */
export type IUnitFormOp =
  | { readonly op: 'add'; readonly seedStore?: string }
  | { readonly op: 'remove'; readonly key: string }
  | { readonly op: 'rename'; readonly key: string; readonly value: string }
  | {
      readonly op: 'set'
      readonly key: string
      readonly field: IUnitFormField
      readonly value: unknown
    }

/**
 * Why an edit was refused: `''` when applied; `empty` or `duplicate` for an empty or already used
 * entry name; `start` for removing the step a flow starts at.
 */
export type IUnitFormRefusal = '' | 'empty' | 'duplicate' | 'start'

/** Config after an edit, and why the edit was refused when it was. */
export type IUnitFormResult = {
  readonly config: Readonly<Record<string, unknown>>
  readonly refusal: IUnitFormRefusal
}

/**
 * `entry` with column `field` set to `value`; a model label, required flag or options, and hook
 * options, drop when empty.
 */
function setColumn(
  kind: IUnitFormKind,
  entry: Readonly<Record<string, unknown>>,
  field: IUnitFormField,
  value: unknown
): Readonly<Record<string, unknown>> {
  /** Config key the column writes. */
  const key = UNIT_FORM_COLUMNS[kind][field]
  if (key === '') return entry
  /** Value as stored. */
  const stored = storedColumnValue(field, value, kind)
  /** Entry without the column, for the cases that drop it. */
  const { [key]: _old, ...rest } = entry
  /** True when a model column holds nothing worth writing. */
  const empty = stored === '' || stored === false || (Array.isArray(stored) && stored.length === 0)
  if ((kind === 'model' || kind === 'flow' || isHookFormKind(kind)) && field !== 'choice' && empty)
    return rest
  return { ...entry, [key]: stored }
}

/** Entry a new row starts with; a context field reads from `store` when one is given. */
function newEntry(kind: IUnitFormKind, store: string | undefined) {
  return kind === 'context'
    ? { ...UNIT_FORM_NEW_ENTRY.context, store: store ?? '' }
    : UNIT_FORM_NEW_ENTRY[kind]
}

/** Entries after `op`, rebuilt in order, or the refusal. */
function editEntries(
  kind: IUnitFormKind,
  entries: Readonly<Record<string, Readonly<Record<string, unknown>>>>,
  op: IUnitFormOp
): { readonly entries: Record<string, unknown>; readonly refusal: IUnitFormRefusal } {
  if (op.op === 'add')
    return {
      entries: { ...entries, [unitFormFreeName(kind, entries)]: newEntry(kind, op.seedStore) },
      refusal: ''
    }
  /** New name of a renamed entry. */
  const name = op.op === 'rename' ? op.value.trim() : op.key
  if (name === '') return { entries, refusal: 'empty' }
  if (name !== op.key && Object.hasOwn(entries, name)) return { entries, refusal: 'duplicate' }
  /** Entries in their order with the edit applied. */
  const next: Record<string, unknown> = {}
  for (const [key, entry] of Object.entries(entries)) {
    if (key !== op.key) next[key] = entry
    else if (op.op === 'rename') next[name] = entry
    else if (op.op === 'set') next[key] = setColumn(kind, entry, op.field, op.value)
  }
  return { entries: next, refusal: '' }
}

/** Applies `op` to the entries of `config`; the rest of the config is kept as it is. */
export function applyUnitFormOp(
  kind: IUnitFormKind,
  config: Readonly<Record<string, unknown>>,
  op: IUnitFormOp
): IUnitFormResult {
  if (removesFlowStart(kind, config, op)) return { config, refusal: 'start' }
  /** Entries after the edit. */
  const edited = editEntries(kind, unitFormEntries(kind, config), op)
  if (edited.refusal !== '') return { config, refusal: edited.refusal }
  /** Config with the edited entries. */
  const result = { ...config, [UNIT_FORM_ENTRIES[kind]]: edited.entries }
  return { config: kind === 'flow' ? followStepRefs(result, op) : result, refusal: '' }
}

export default defineHelper({})
