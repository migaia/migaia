/**
 * Structured views of a Material Center draft, built from the metadata the service extracted from
 * its source (`governance.inspectSource`). Every row comes from the draft; before the draft is read
 * the tables are empty.
 */
import { defineHelper } from '@migaia/part-host'

/** One theme token row: the token and its value in the dark and light themes. */
export type IGovThemeRow = {
  readonly id: string
  readonly token: string
  readonly dark: string
  readonly light: string
}

/** One theme of the live preview with its token map. */
export type IGovThemePreview = {
  readonly name: string
  readonly tokens: Readonly<Record<string, string>>
}

/** Object field of `value`, or an empty object. */
function recordOf(value: unknown): Readonly<Record<string, unknown>> {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
    ? (value as Readonly<Record<string, unknown>>)
    : {}
}

/** String values of an object field; other values are dropped. */
function textMap(value: unknown): Readonly<Record<string, string>> {
  /** Kept entries. */
  const out: Record<string, string> = {}
  for (const [key, entry] of Object.entries(recordOf(value))) {
    if (typeof entry === 'string') out[key] = entry
  }
  return out
}

/** Token rows of a theme: tokens in first-seen order across the dark, then light theme. */
function themeRowsOf(tokens: Readonly<Record<string, unknown>>): readonly IGovThemeRow[] {
  /** Dark theme tokens. */
  const dark = textMap(tokens.dark)
  /** Light theme tokens. */
  const light = textMap(tokens.light)
  /** Rows by token, in first-seen order. */
  const rows = new Map<string, IGovThemeRow>()
  for (const token of [...Object.keys(dark), ...Object.keys(light)]) {
    if (!rows.has(token)) {
      rows.set(token, { id: token, token, dark: dark[token] ?? '', light: light[token] ?? '' })
    }
  }
  return [...rows.values()]
}

/** Message rows: one per key in first-seen order across the Chinese, then English catalog. */
function messageRowsOf(locales: Readonly<Record<string, unknown>>) {
  /** Chinese texts. */
  const zh = textMap(locales.zh)
  /** English texts. */
  const en = textMap(locales.en)
  /** Rows by key. */
  const rows = new Map<string, { id: string; key: string; zh: string; en: string }>()
  for (const key of [...Object.keys(zh), ...Object.keys(en)]) {
    if (!rows.has(key)) rows.set(key, { id: key, key, zh: zh[key] ?? '', en: en[key] ?? '' })
  }
  return [...rows.values()]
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
 * Structured model of a draft. `meta` is the extracted metadata (empty before the draft is read);
 * `draftKind` names the kind while `meta` has none.
 */
export function buildGovStructuredModel(
  meta: Readonly<Record<string, unknown>>,
  draftKind: string
) {
  /** Kind the views follow. */
  const kind = typeof meta.kind === 'string' ? meta.kind : draftKind
  /** Theme token maps by theme name. */
  const tokens = recordOf(meta.tokens)
  return {
    isThemeKind: kind === 'theme',
    isMessagesKind: kind === 'messages',
    isErrorsKind: kind === 'errors',
    isContractKind: kind !== 'theme' && kind !== 'messages' && kind !== 'errors',
    themeRows: themeRowsOf(tokens),
    themePreview: Object.entries(tokens).map(([name, map]): IGovThemePreview => ({
      name,
      tokens: textMap(map)
    })),
    messageRows: messageRowsOf(recordOf(meta.locales)),
    errorRows: Object.entries(textMap(meta.codes)).map(([code, message]) => ({
      id: code,
      code,
      message
    })),
    contractRows: Object.entries(meta)
      .filter(([field]) => field !== 'kind')
      .map(([field, value]) => ({ id: field, field, value: fieldText(value) }))
  }
}

export default defineHelper({})
