/** Unit kinds the Data tab row form edits, and the config shape of each: entries key and columns. */
import { defineHelper } from '@migaia/part-host'
import { ModelFieldType, type IAppErrorSeverity } from '@migaia/part-runtime'

/**
 * Lists the row form edits: model fields, context fields, error codes, and a hook's arguments
 * (`hookArgs`) or returned values (`hookResult`), and a flow's steps. Every other unit kind keeps
 * the config text only.
 */
export const UNIT_FORM_KINDS = [
  'model',
  'context',
  'errors',
  'hookArgs',
  'hookResult',
  'flow'
] as const

/** One list the row form edits. */
export type IUnitFormKind = (typeof UNIT_FORM_KINDS)[number]

/** Lists of a hook unit, picked by the section switch of the row form. */
export const UnitFormSection = {
  /** Arguments a node passes to the hook. */
  args: 'args',
  /** Values the hook returns. */
  result: 'result'
} as const

export type UnitFormSection = keyof typeof UnitFormSection

/** Config key holding the named entries of each form kind. */
export const UNIT_FORM_ENTRIES: Readonly<Record<IUnitFormKind, string>> = {
  model: 'fields',
  context: 'fields',
  errors: 'codes',
  hookArgs: 'args',
  hookResult: 'result',
  flow: 'steps'
}

/** Prop types a hook argument or returned value may declare, in the order the form offers them. */
export const HOOK_VALUE_TYPES: readonly string[] = [
  'string',
  'number',
  'boolean',
  'array',
  'object',
  'enum',
  'any'
]

/** True for the two hook lists. */
export function isHookFormKind(kind: IUnitFormKind): boolean {
  return kind === 'hookArgs' || kind === 'hookResult'
}

/** List the row form edits for a unit of `unitKind` with `section` open; none for other kinds. */
export function unitFormKindOf(unitKind: string, section: unknown): IUnitFormKind | undefined {
  if (unitKind === 'hook') return section === UnitFormSection.result ? 'hookResult' : 'hookArgs'
  return unitKind === 'model' ||
    unitKind === 'context' ||
    unitKind === 'errors' ||
    unitKind === 'flow'
    ? unitKind
    : undefined
}

/** Severities an error code may declare, in the order the form offers them. */
export const ERROR_SEVERITIES: readonly IAppErrorSeverity[] = ['info', 'warning', 'error', 'fatal']

/** Model field types, in the order `ModelFieldType` declares them. */
export const MODEL_FIELD_TYPES: readonly string[] = Object.keys(ModelFieldType)

/** Row form column an edit sets: see `IUnitFormRow` for what each column means per kind. */
export type IUnitFormField = 'choice' | 'text' | 'flag' | 'extra'

/** Entry config keys that each column writes, per kind; `''` marks a column the kind lacks. */
export const UNIT_FORM_COLUMNS: Readonly<
  Record<IUnitFormKind, Readonly<Record<IUnitFormField, string>>>
> = {
  model: { choice: 'type', text: 'label', flag: 'required', extra: 'options' },
  context: { choice: 'store', text: 'select', flag: '', extra: '' },
  errors: { choice: 'severity', text: 'message', flag: 'report', extra: '' },
  hookArgs: { choice: 'type', text: '', flag: '', extra: 'options' },
  hookResult: { choice: 'type', text: '', flag: '', extra: 'options' },
  flow: { choice: '', text: 'next', flag: '', extra: 'features' }
}

export default defineHelper({})
