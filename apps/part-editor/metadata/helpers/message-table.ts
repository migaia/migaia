/** Rows of the Data tab messages table: every key of a messages unit with its zh and en texts. */
import { defineHelper } from '@migaia/part-host'
import { readUnitLocales } from '@migaia/part-plugin-studio'
import type { IUnit } from '../types.ts'

/** A key a messages table add may use: a letter, then letters, digits, `.`, `-` or `_`. */
export const MESSAGE_KEY_PATTERN = /^[A-Za-z][\w.-]*$/

/** One key with its texts; a text the catalog lacks is empty. */
export type IMessageRow = { readonly key: string; readonly zh: string; readonly en: string }

/** Every key of `unit` in catalog order (zh keys first, then keys only en has). */
export function messageRows(unit: IUnit): readonly IMessageRow[] {
  /** Locale tables of the unit. */
  const locales = readUnitLocales(unit) ?? {}
  /** Keys in first-seen order. */
  const keys = new Set([...Object.keys(locales.zh ?? {}), ...Object.keys(locales.en ?? {})])
  return [...keys].map((key) => ({
    key,
    zh: locales.zh?.[key] ?? '',
    en: locales.en?.[key] ?? ''
  }))
}

/** Rows whose key or text contains `filter`, case ignored; all rows for an empty filter. */
export function filterMessageRows(
  rows: readonly IMessageRow[],
  filter: string
): readonly IMessageRow[] {
  /** Filter in lower case. */
  const needle = filter.trim().toLowerCase()
  if (needle === '') return rows
  return rows.filter((row) => `${row.key}\n${row.zh}\n${row.en}`.toLowerCase().includes(needle))
}

export default defineHelper({})
