/**
 * Rows of the binding picker: the host's typed source tree flattened into rows, filtered
 * by the search text and the picker mode, with each kept row's ancestors kept too. Every row knows
 * the binding it writes, whether it can fill the prop and, for a list source, its default item
 * key.
 */
import { defineHelper, type IBindingSourceEntry, type IBindingSourceGroup } from '@migaia/part-host'
import type { IBindingPickerMode } from '../stores/ui.ts'

/** One flattened picker row. */
export type IPickerRow = {
  /** Canonical label; also the row key and `data-binding`. */
  readonly label: string
  readonly type: string
  /** JSON of the binding the row writes; empty for a heading. */
  readonly bindingKey: string
  /** True when choosing the row writes nothing (heading, or a type that cannot fill the prop). */
  readonly disabled: boolean
  /** Tooltip saying why a bindable row is disabled; empty otherwise. */
  readonly reason: string
  /** Item key a list source defaults to: its first scalar item field; empty otherwise. */
  readonly itemKey: string
  /** Index of the parent row, -1 at the top. */
  readonly parent: number
  /** True when the row itself passes the search and mode filter. */
  readonly match: boolean
}

/** One picker group with its kept rows. */
export type IPickerGroup = {
  readonly kind: string
  readonly testId: string
  readonly title: string
  readonly rows: readonly IPickerRow[]
}

/** Item field types a list key can use. */
const KEY_TYPES = new Set(['string', 'number'])

/** Default item key of an array entry: its first child with a string or number type. */
function defaultItemKey(entry: IBindingSourceEntry): string {
  /** First child usable as a key. */
  const child = (entry.children ?? []).find((c) => KEY_TYPES.has(c.type))
  return child === undefined ? '' : (child.label.split('[].').pop() ?? '')
}

/** Picker filter: the lowercased search text and the mode. */
type IPickerFilter = { readonly search: string; readonly mode: IBindingPickerMode }

/** True when `entry` itself passes `filter`. */
function matches(entry: IBindingSourceEntry, filter: IPickerFilter): boolean {
  if (filter.search !== '' && !entry.label.toLowerCase().includes(filter.search)) return false
  return filter.mode === 'prop' || (entry.binding !== null && entry.fits === true)
}

/**
 * Appends `entries` and their descendants to `out` in display order. Recursion depth is the depth
 * of the typed tree, kept finite by the host's alias guard.
 */
function flattenEntries(
  entries: readonly IBindingSourceEntry[],
  parent: number,
  context: { readonly filter: IPickerFilter; readonly why: string; readonly out: IPickerRow[] }
): void {
  for (const entry of entries) {
    /** True when the entry cannot fill the prop. */
    const unfit = entry.binding !== null && entry.fits === false
    context.out.push({
      label: entry.label,
      type: entry.type,
      bindingKey: entry.binding === null ? '' : JSON.stringify(entry.binding),
      disabled: entry.binding === null || unfit,
      reason: unfit ? context.why.replace('{type}', entry.type) : '',
      itemKey: defaultItemKey(entry),
      parent,
      match: matches(entry, context.filter)
    })
    flattenEntries(entry.children ?? [], context.out.length - 1, context)
  }
}

/** Rows that match, plus their ancestors, in display order. O(rows): each row is marked once. */
function keptRows(rows: readonly IPickerRow[]): IPickerRow[] {
  /** Kept flags by row index. */
  const kept = rows.map(() => false)
  for (let i = 0; i < rows.length; i += 1) {
    if (!(rows[i] as IPickerRow).match) continue
    for (let at = i; at >= 0 && !kept[at]; at = (rows[at] as IPickerRow).parent) kept[at] = true
  }
  return rows.filter((_, i) => kept[i])
}

/**
 * Picker groups of `groups` for `mode` and `search`, in source order, without empty groups. `why`
 * is the disabled-row tooltip, with `{type}` standing for the row's type.
 */
export function pickerGroups(
  groups: readonly IBindingSourceGroup[],
  options: { readonly mode: IBindingPickerMode; readonly search: string; readonly why: string },
  locale: 'en' | 'zh'
): IPickerGroup[] {
  /** Filter shared by every group. */
  const filter: IPickerFilter = { search: options.search.trim().toLowerCase(), mode: options.mode }
  /** Groups with kept rows. */
  const out: IPickerGroup[] = []
  for (const group of groups) {
    /** Flattened rows of the group. */
    const rows: IPickerRow[] = []
    flattenEntries(group.entries, -1, { filter, why: options.why, out: rows })
    /** Rows shown. */
    const shown = keptRows(rows)
    if (shown.length > 0)
      out.push({
        kind: group.kind,
        testId: `binding-group-${group.kind}`,
        title: group.title[locale],
        rows: shown
      })
  }
  return out
}

export default defineHelper({})
