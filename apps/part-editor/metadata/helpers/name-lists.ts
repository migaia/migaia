/**
 * Named lists typed as one line, `name: item, item; name:`: the branches of a form (each with the
 * fields only it shows) and the actions of a store (each with its payload keys) use this text.
 */
import { defineHelper } from '@migaia/part-host'

/** Items of each name, keyed by name. */
export type INameLists = Readonly<Record<string, readonly string[]>>

/** Lists typed as `name: item, item; name:`; blank entries, names and items are skipped. */
export function parseNameLists(typed: string): Record<string, string[]> {
  /** Lists read so far. */
  const lists: Record<string, string[]> = {}
  for (const entry of typed.split(';')) {
    /** Position of the name end. */
    const colon = entry.indexOf(':')
    /** List name. */
    const name = (colon < 0 ? entry : entry.slice(0, colon)).trim()
    if (name === '') continue
    lists[name] = (colon < 0 ? '' : entry.slice(colon + 1))
      .split(',')
      .map((item) => item.trim())
      .filter((item) => item !== '')
  }
  return lists
}

/** Text of `lists` as typed: `name: item, item; name:`; empty for none. */
export function nameListsText(lists: INameLists | undefined): string {
  return Object.entries(lists ?? {})
    .map(([name, items]) => `${name}:${items.length > 0 ? ` ${items.join(', ')}` : ''}`)
    .join('; ')
}

export default defineHelper({})
