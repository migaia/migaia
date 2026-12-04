/** Palette part filter: the active filter and the search text a part must pass to be listed. */
import { defineHelper } from '@migaia/part-host'
import type { IPaletteFilter } from '../stores/ui.ts'
import type { IPaletteItem } from '../types.ts'

/** What a palette part must pass to be listed. */
export type IPaletteMatch = {
  readonly filter: IPaletteFilter
  /** Lowercased, trimmed search text; empty matches every part. */
  readonly needle: string
  readonly favourites: ReadonlySet<string>
  readonly recent: ReadonlySet<string>
}

/** True when `text` contains the lowercased `needle`, ignoring case. */
function contains(text: string | undefined, needle: string): boolean {
  return (text ?? '').toLowerCase().includes(needle)
}

/** True when `item` passes the filter and its id, title, category or description holds the needle. */
export function matchesPalette(item: IPaletteItem, match: IPaletteMatch): boolean {
  if (match.filter === 'favs' && !match.favourites.has(item.id)) return false
  if (match.filter === 'recent' && !match.recent.has(item.id)) return false
  if (match.needle === '') return true
  return (
    contains(item.id, match.needle) ||
    contains(item.label, match.needle) ||
    contains(item.category, match.needle) ||
    contains(item.description, match.needle)
  )
}

export default defineHelper({})
