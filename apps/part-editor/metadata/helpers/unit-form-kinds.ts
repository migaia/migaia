/** Unit kinds the Data tab row form edits, and the config shape of each: entries key and columns. */
import { defineHelper } from '@migaia/part-host'
import { ModelFieldType, type IAppErrorSeverity } from '@migaia/part-runtime'

/** Unit kinds the row form edits; every other kind keeps the config text only. */
export const UNIT_FORM_KINDS = ['model', 'context', 'errors'] as const

/** One unit kind the row form edits. */
export type IUnitFormKind = (typeof UNIT_FORM_KINDS)[number]

/** Config key holding the named entries of each form kind. */
export const UNIT_FORM_ENTRIES: Readonly<Record<IUnitFormKind, string>> = {
  model: 'fields',
  context: 'fields',
  errors: 'codes'
}

/** Severities an error code may declare, in the order the form offers them. */
export const ERROR_SEVERITIES: readonly IAppErrorSeverity[] = ['info', 'warning', 'error', 'fatal']

/** Model field types, in the order `ModelFieldType` declares them. */
export const MODEL_FIELD_TYPES: readonly string[] = Object.keys(ModelFieldType)

/** True when the row form edits units of `kind`. */
export function isUnitFormKind(kind: string): kind is IUnitFormKind {
  return (UNIT_FORM_KINDS as readonly string[]).includes(kind)
}

/** Row form column an edit sets: see `IUnitFormRow` for what each column means per kind. */
export type IUnitFormField = 'choice' | 'text' | 'flag' | 'extra'

/** Entry config keys that each column writes, per kind; `''` marks a column the kind lacks. */
export const UNIT_FORM_COLUMNS: Readonly<
  Record<IUnitFormKind, Readonly<Record<IUnitFormField, string>>>
> = {
  model: { choice: 'type', text: 'label', flag: 'required', extra: 'options' },
  context: { choice: 'store', text: 'select', flag: '', extra: '' },
  errors: { choice: 'severity', text: 'message', flag: 'report', extra: '' }
}

/** Entry a new row starts with, per kind. */
export const UNIT_FORM_NEW_ENTRY: Readonly<
  Record<IUnitFormKind, Readonly<Record<string, unknown>>>
> = {
  model: { type: 'string' },
  context: { store: '', select: '' },
  errors: { message: '', severity: 'error', report: false }
}

/** First `field<n>` (or `CODE_<n>` for error codes) name not used by `entries`. */
export function unitFormFreeName(
  kind: IUnitFormKind,
  entries: Readonly<Record<string, unknown>>
): string {
  /** Name prefix of the kind. */
  const prefix = kind === 'errors' ? 'CODE_' : 'field'
  let n = Object.keys(entries).length + 1
  while (Object.hasOwn(entries, `${prefix}${n}`)) n += 1
  return `${prefix}${n}`
}

/** Column value as the config stores it: enum options split from comma-separated text. */
export function storedColumnValue(field: IUnitFormField, value: unknown): unknown {
  if (field === 'flag') return value === true
  if (field !== 'extra') return String(value)
  return String(value)
    .split(',')
    .map((s) => s.trim())
    .filter((s) => s !== '')
}

export default defineHelper({})
