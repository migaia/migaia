/**
 * Row form of the Data tab unit config editor: the unit kinds whose config is a record of named
 * entries (model fields, context fields, error codes), and the rows the form shows for one config.
 */
import { defineHelper } from '@migaia/part-host'
import { ModelFieldType } from '@migaia/part-runtime'
import { isHookFormKind, type IUnitFormKind } from './unit-form-kinds.ts'
import { unitFormEntries } from './unit-form-entries.ts'
import { unitFormChoices, type IUnitFormChoice } from './unit-form-choices.ts'
import { flowTransitionsText } from './unit-form-values.ts'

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

/** Text of `value` when it is a string, else empty. */
function textOf(value: unknown): string {
  return typeof value === 'string' ? value : ''
}

/** Form row of flow step `name`: next steps as text, Features as the list column. */
function flowRowOf(name: string, step: Readonly<Record<string, unknown>>, index: number) {
  return {
    index,
    key: name,
    name,
    choice: '',
    choices: [],
    text: flowTransitionsText(step.next),
    flag: false,
    extra: Array.isArray(step.features) ? step.features.map(String).join(', ') : '',
    extraDisabled: false
  }
}

/** Form row for the entry `name` of a `kind` config. */
function rowOf(
  kind: IUnitFormKind,
  name: string,
  entry: Readonly<Record<string, unknown>>,
  index: number,
  choices: readonly IUnitFormChoice[]
): IUnitFormRow {
  if (kind === 'flow') return flowRowOf(name, entry, index)
  /** Enum options, when the entry lists them. */
  const options = Array.isArray(entry.options) ? entry.options.map(String) : []
  /** True for a hook argument or returned value: a type and enum options only. */
  const hook = isHookFormKind(kind)
  /** Value the choice select shows. */
  const choice = textOf(
    kind === 'model' || hook ? entry.type : kind === 'context' ? entry.store : entry.severity
  )
  return {
    index,
    key: name,
    name,
    choice,
    choices,
    text: hook
      ? ''
      : textOf(kind === 'model' ? entry.label : kind === 'context' ? entry.select : entry.message),
    flag: !hook && (kind === 'model' ? entry.required : entry.report) === true,
    extra: options.join(', '),
    extraDisabled: choice !== ModelFieldType.enum
  }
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
