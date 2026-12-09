/**
 * Row form of the Data tab unit config editor: the unit kinds whose config is a record of named
 * entries (model fields, context fields, error codes), and the rows the form shows for one config.
 */
import { defineHelper } from '@migaia/part-host'
import { ModelFieldType } from '@migaia/part-runtime'
import {
  ERROR_SEVERITIES,
  MODEL_FIELD_TYPES,
  UNIT_FORM_ENTRIES,
  type IUnitFormKind
} from './unit-form-kinds.ts'

/** One option of a row's choice select. */
export type IUnitFormChoice = { readonly value: string; readonly label: string }

/**
 * One entry as the form shows it. `key` is the entry name in the config; `choice` is the model
 * field type, the context field store or the error severity; `text` is the label, the store field
 * or the message; `flag` is required or report; `extra` holds enum options as comma-separated
 * text.
 */
export type IUnitFormRow = {
  readonly index: number
  readonly key: string
  readonly name: string
  readonly choice: string
  readonly choices: readonly IUnitFormChoice[]
  readonly text: string
  readonly flag: boolean
  readonly extra: string
  readonly extraDisabled: boolean
}

/** Named entries of `config` for a form kind; a missing or broken record reads as empty. */
export function unitFormEntries(
  kind: IUnitFormKind,
  config: Readonly<Record<string, unknown>>
): Readonly<Record<string, Readonly<Record<string, unknown>>>> {
  /** Value under the kind's entries key. */
  const entries = config[UNIT_FORM_ENTRIES[kind]]
  if (entries === null || typeof entries !== 'object' || Array.isArray(entries)) return {}
  return entries as Readonly<Record<string, Readonly<Record<string, unknown>>>>
}

/** Text of `value` when it is a string, else empty. */
function textOf(value: unknown): string {
  return typeof value === 'string' ? value : ''
}

/** Form row for the entry `name` of a `kind` config. */
function rowOf(
  kind: IUnitFormKind,
  name: string,
  entry: Readonly<Record<string, unknown>>,
  index: number,
  choices: readonly IUnitFormChoice[]
): IUnitFormRow {
  /** Enum options, when the entry lists them. */
  const options = Array.isArray(entry.options) ? entry.options.map(String) : []
  /** Value the choice select shows. */
  const choice = textOf(
    kind === 'model' ? entry.type : kind === 'context' ? entry.store : entry.severity
  )
  return {
    index,
    key: name,
    name,
    choice,
    choices,
    text: textOf(
      kind === 'model' ? entry.label : kind === 'context' ? entry.select : entry.message
    ),
    flag: (kind === 'model' ? entry.required : entry.report) === true,
    extra: options.join(', '),
    extraDisabled: choice !== ModelFieldType.enum
  }
}

/** Choice options of a `kind` row: field types, project stores or severities. */
export function unitFormChoices(
  kind: IUnitFormKind,
  storeIds: readonly string[]
): readonly IUnitFormChoice[] {
  /** Values offered, before labelling. */
  const values =
    kind === 'model' ? MODEL_FIELD_TYPES : kind === 'context' ? storeIds : ERROR_SEVERITIES
  return values.map((value) => ({ value, label: value }))
}

/** Rows of every entry of `config`, in config order. */
export function unitFormRows(
  kind: IUnitFormKind,
  config: Readonly<Record<string, unknown>>,
  storeIds: readonly string[]
): readonly IUnitFormRow[] {
  /** Choice options shared by every row. */
  const choices = unitFormChoices(kind, storeIds)
  return Object.entries(unitFormEntries(kind, config)).map(([name, entry], index) =>
    rowOf(kind, name, entry ?? {}, index, choices)
  )
}

export default defineHelper({})
