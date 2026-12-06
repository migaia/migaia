/** Contract table rows of a governance draft: one row per top-level config field. */
import { defineHelper } from '@migaia/part-host'

/** One contract field; `isText` rows are edited in place, `isSummary` rows only shown. */
export type IGovContractRow = {
  readonly id: string
  readonly field: string
  readonly value: string
  readonly isText: boolean
  readonly isSummary: boolean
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

/** Rows of every config field except `kind`; a field holding text can be edited in place. */
export function contractRowsOf(
  meta: Readonly<Record<string, unknown>>
): readonly IGovContractRow[] {
  return Object.entries(meta)
    .filter(([field]) => field !== 'kind')
    .map(([field, value]) => ({
      id: field,
      field,
      value: fieldText(value),
      isText: typeof value === 'string',
      isSummary: typeof value !== 'string'
    }))
}

export default defineHelper({})
