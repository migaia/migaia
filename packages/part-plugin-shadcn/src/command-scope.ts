/**
 * Scope a `shadcn:command` shares with its composed children: the query typed into
 * `shadcn:command-input`, the selected values `shadcn:command-item` marks, and the reporters for a
 * new query or a picked item.
 */
import { createContext } from 'react'

/** Query, selection and reporters of the enclosing command. */
export type ICommandScope = {
  readonly query: string
  readonly selected: ReadonlySet<string>
  readonly search: (query: string) => void
  readonly select: (value: string) => void
}

/** Scope outside any command: empty query, nothing selected, edits and picks dropped. */
export const CommandScope = createContext<ICommandScope>({
  query: '',
  selected: new Set(),
  search: () => undefined,
  select: () => undefined
})

/** True when `query` is empty or occurs, ignoring case, in `text` or `value`. */
export function matchesCommandQuery(query: string, text: string, value: string): boolean {
  /** Trimmed lowercase needle. */
  const needle = query.trim().toLowerCase()
  return (
    needle.length === 0 ||
    text.toLowerCase().includes(needle) ||
    value.toLowerCase().includes(needle)
  )
}
