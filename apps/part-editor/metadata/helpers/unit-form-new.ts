/** New rows of the Data tab row form: the entry each kind starts with and its free name. */
import { defineHelper } from '@migaia/part-host'
import type { IUnitFormKind } from './unit-form-kinds.ts'

/** Entry a new row starts with, per kind. */
export const UNIT_FORM_NEW_ENTRY: Readonly<
  Record<IUnitFormKind, Readonly<Record<string, unknown>>>
> = {
  model: { type: 'string' },
  context: { store: '', select: '' },
  errors: { message: '', severity: 'error', report: false },
  hookArgs: { type: 'string' },
  hookResult: { type: 'string' },
  flow: {}
}

/** Name prefix of new entries, per kind. */
const NEW_NAME_PREFIX: Readonly<Record<IUnitFormKind, string>> = {
  model: 'field',
  context: 'field',
  errors: 'CODE_',
  hookArgs: 'arg',
  hookResult: 'value',
  flow: 'step'
}

/** First `<prefix><n>` name (`field3`, `CODE_2`, `arg3`) not used by `entries`. */
export function unitFormFreeName(
  kind: IUnitFormKind,
  entries: Readonly<Record<string, unknown>>
): string {
  /** Name prefix of the kind. */
  const prefix = NEW_NAME_PREFIX[kind]
  let n = Object.keys(entries).length + 1
  while (Object.hasOwn(entries, `${prefix}${n}`)) n += 1
  return `${prefix}${n}`
}

export default defineHelper({})
