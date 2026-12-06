/** Config paths of the Material Center's editable table cells, and the draft metadata they change. */
import { defineHelper } from '@migaia/part-host'

/** Structured tables whose cells edit one text of the draft. */
export const GovEditTable = {
  /** Theme tokens: rows are token names, columns theme names (`dark`, `light`). */
  theme: 'theme',
  /** Message catalog: rows are message keys, columns locales (`zh`, `en`). */
  messages: 'messages',
  /** Error table: rows are codes, the one editable column is the message. */
  errors: 'errors',
  /** Contract fields: rows are top-level config keys holding text, the column is the value. */
  contract: 'contract'
} as const

export type GovEditTable = keyof typeof GovEditTable

/**
 * Config path of the cell at `rowKey` and `column` of `table`, or undefined for an unknown table.
 * It mirrors how `buildGovStructuredModel` reads the rows from the same metadata.
 */
export function govTextPath(
  table: string,
  rowKey: string,
  column: string
): readonly string[] | undefined {
  if (table === GovEditTable.theme) return ['tokens', column, rowKey]
  if (table === GovEditTable.messages) return ['locales', column, rowKey]
  if (table === GovEditTable.errors) return ['codes', rowKey]
  if (table === GovEditTable.contract) return [rowKey]
  return undefined
}

/** Copy of `meta` with `value` at `path`; each object on the path is copied, the rest shared. */
export function withMetaText(
  meta: Readonly<Record<string, unknown>>,
  path: readonly string[],
  value: string
): Readonly<Record<string, unknown>> {
  if (path.length === 0) return meta
  /** Objects along the path, from `meta` down to the parent of the leaf. */
  const levels: Readonly<Record<string, unknown>>[] = [meta]
  for (let i = 0; i < path.length - 1; i += 1) {
    /** Next level, or an empty object where the path is new. */
    const next = levels[i]![path[i]!]
    levels.push(next !== null && typeof next === 'object' ? (next as Record<string, unknown>) : {})
  }
  /** Rebuilt object, from the leaf parent back up to the root. */
  let built: unknown = value
  for (let i = path.length - 1; i >= 0; i -= 1) built = { ...levels[i], [path[i]!]: built }
  return built as Readonly<Record<string, unknown>>
}

export default defineHelper({})
