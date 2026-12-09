/** Contract table rows of a governance draft: one row per top-level config field. */
import { defineHelper } from '@migaia/part-host'
import { listCellText, type IGovListDraft } from './gov-json-draft.ts'

/**
 * One contract field. `isText` rows edit their text; `isList` rows edit a string list as
 * comma-separated text and `isFlag` rows a yes/no switch (`flag`), both in JSON drafts only;
 * `isSummary` rows are only shown.
 */
export type IGovContractRow = {
  readonly id: string
  readonly field: string
  readonly value: string
  readonly isText: boolean
  readonly isList: boolean
  readonly isFlag: boolean
  readonly flag: boolean
  readonly isSummary: boolean
}

/** Whether `value` is a list holding only text. */
function isTextList(value: unknown): boolean {
  return Array.isArray(value) && value.every((entry) => typeof entry === 'string')
}

/** A contract field value as one line of text: lists joined, maps as `key: value`, empty as `—`. */
function fieldText(value: unknown): string {
  if (Array.isArray(value)) return value.length === 0 ? '—' : value.map(String).join(', ')
  if (value !== null && typeof value === 'object') {
    /** Map entries. */
    const entries = Object.entries(value as Record<string, unknown>)
    return entries.length === 0 ? '—' : entries.map(([k, v]) => `${k}: ${String(v)}`).join(', ')
  }
  return value === undefined || value === '' ? '—' : String(value)
}

/**
 * Rows of every config field except `kind`. Text is editable in every draft; text lists and yes/no
 * fields only when `json` is true, since the service rewrites only text in define sources. A list
 * row shows the text typed into it (`listDraft`) while that text still reads as its list.
 */
export function contractRowsOf(
  meta: Readonly<Record<string, unknown>>,
  json = false,
  listDraft?: IGovListDraft
): readonly IGovContractRow[] {
  return Object.entries(meta)
    .filter(([field]) => field !== 'kind')
    .map(([field, value]) => {
      /** Editable as a list. */
      const isList = json && isTextList(value)
      /** Editable as a switch. */
      const isFlag = json && typeof value === 'boolean'
      /** Editable as text. */
      const isText = typeof value === 'string'
      return {
        id: field,
        field,
        value: isList ? listCellText(listDraft, field, value as string[]) : fieldText(value),
        isText,
        isList,
        isFlag,
        flag: value === true,
        isSummary: !isText && !isList && !isFlag
      }
    })
}

export default defineHelper({})
