/**
 * Nesting of palette parts: which listed parts are used inside another listed part, so their rows
 * go under that parent's row.
 */
import { defineHelper } from '@migaia/part-host'
import type { IPaletteItem } from '../types.ts'
import { itemRow, type IItemRowContext, type IPaletteRow } from './palette-item-rows.ts'

/** True when `item` is listed under its parent's row rather than in its own group. */
export function isNested(item: IPaletteItem, context: IItemRowContext): boolean {
  return context.nested.has(item.id)
}

/** Appends the row of `item` and, when the user opened it, the rows of its inner parts. */
export function pushItemRows(
  rows: IPaletteRow[],
  item: IPaletteItem,
  context: IItemRowContext
): void {
  /** Parts listed under this one. */
  const inner = context.children.get(item.id) ?? []
  rows.push(itemRow(item, context, false, inner.length))
  if (!context.openParents.has(item.id)) return
  for (const child of inner) rows.push(itemRow(child, context, true, 0))
}

/** What the nesting reads of one palette scope: its groups and their parts. */
type IPaletteNestingScope = {
  readonly groups: readonly { readonly items: readonly IPaletteItem[] }[]
}

/** Which listed parts go under which listed part. */
export type IPaletteNesting = {
  /** Inner parts of each listed parent, by parent id, in palette order. */
  readonly children: ReadonlyMap<string, readonly IPaletteItem[]>
  /** Ids of the parts listed under a parent instead of in their own group. */
  readonly nested: ReadonlySet<string>
}

/** Nesting while a search or filter is on: every part has its own row. */
export const NO_NESTING: IPaletteNesting = { children: new Map(), nested: new Set() }

/**
 * Outermost listed part above part `id`, following `owners` (part id to its listed parent) and
 * caching each answer in `roots`. A part with no listed parent is its own root. Each part is walked
 * once over all calls, so resolving every part is O(n). A loop in the declared parents stops at the
 * first part met twice.
 */
function rootOf(id: string, owners: ReadonlyMap<string, string>, roots: Map<string, string>) {
  /** Parts walked in this call. */
  const path = new Set<string>()
  /** Part the walk stands on. */
  let current = id
  while (!roots.has(current) && owners.has(current) && !path.has(current)) {
    path.add(current)
    current = owners.get(current) as string
  }
  /** Root the walk reached. */
  const root = roots.get(current) ?? current
  for (const walked of path) roots.set(walked, root)
  return root
}

/**
 * Places each part whose declared parent is listed in the same scope under that parent's outermost
 * listed ancestor, so a part declared inside another sub-part is still shown. A part whose parent
 * is not in its scope keeps its own row. O(n) over the listed parts.
 */
export function nestParts(scopes: readonly IPaletteNestingScope[]): IPaletteNesting {
  /** Every listed part in palette order. */
  const items: IPaletteItem[] = []
  /** Scope index of every listed part: parts nest only inside their own scope. */
  const scopeOf = new Map<string, number>()
  // Bounded: computePalette returns the 4 fixed palette scopes.
  for (const [index, scope] of scopes.entries()) {
    for (const group of scope.groups) {
      for (const item of group.items) {
        items.push(item)
        scopeOf.set(item.id, index)
      }
    }
  }
  /** Listed parent, in the same scope, of each part that has one. */
  const owners = new Map<string, string>()
  for (const item of items) {
    if (item.owner !== undefined && scopeOf.get(item.owner) === scopeOf.get(item.id)) {
      owners.set(item.id, item.owner)
    }
  }
  /** Cached outermost listed ancestor of each walked part. */
  const roots = new Map<string, string>()
  /** Inner parts by root id. */
  const children = new Map<string, IPaletteItem[]>()
  /** Parts placed under a root. */
  const nested = new Set<string>()
  for (const item of items) {
    if (!owners.has(item.id)) continue
    /** Outermost listed ancestor. */
    const root = rootOf(item.id, owners, roots)
    if (root === item.id) continue
    nested.add(item.id)
    /** Bucket of the root. */
    const bucket = children.get(root)
    if (bucket === undefined) children.set(root, [item])
    else bucket.push(item)
  }
  return { children, nested }
}

export default defineHelper({})
