/**
 * Parts palette projection: one flat list of scope headers, category headers, part chips and empty
 * notes that the palette row template renders, after the search text, the filter and the closed
 * scopes, plus the filter button styles and labels. A part used inside another listed part is
 * listed under that parent's chip while the parent is open: parents used on the path to the
 * selected node start open, others closed, and the user's own choice for a parent wins. While the
 * user searches or filters, every matching part is listed on its own.
 */
import { defineDerive, normalizeUiLocale } from '@migaia/part-host'
import { matchesPalette } from '../helpers/palette-filter.ts'
import {
  PALETTE_MARKS,
  type IItemRowContext,
  type IPaletteRow
} from '../helpers/palette-item-rows.ts'
import { partsOnPath } from '../helpers/canvas-path.ts'
import { without } from '../helpers/palette-lists.ts'
import { isNested, nestParts, NO_NESTING, pushItemRows } from '../helpers/palette-nesting.ts'
import { studioMessages } from '../messages/studio.ts'
import type { IPaletteState } from '../stores/palette.ts'
import type { IPaletteFilter } from '../stores/ui.ts'
import type { IPage, IState } from '../types.ts'
import type { IPaletteGroup } from '../types-ext.ts'
import { computePalette } from './palette.ts'

/** What the rows of one palette view are built from. */
type IRowContext = IItemRowContext & {
  /** Closed scope keys, as stored. */
  readonly closed: readonly string[]
}

/** One palette scope as `computePalette` lists it. */
type IPaletteScope = ReturnType<typeof computePalette>['scopes'][number]

/**
 * Parents whose inner parts are shown: those the user opened in `choices`, and the parts in
 * `onPath` (used on the path to the selected node) the user did not close. O(path + choices).
 */
function openParentsOf(
  onPath: readonly string[],
  choices: Readonly<Record<string, boolean>>
): Set<string> {
  /** Open parents. */
  const open = new Set<string>()
  for (const id of onPath) if (choices[id] !== false) open.add(id)
  for (const [id, chosen] of Object.entries(choices)) if (chosen) open.add(id)
  return open
}

/** Appends the header and parts of `group` that pass the match; returns how many parts passed. */
function pushGroupRows(
  rows: IPaletteRow[],
  group: IPaletteGroup,
  scopeTitle: string,
  context: IRowContext
): number {
  /** Parts of the group that pass the match and are not listed under a parent. */
  const items = group.items.filter(
    (item) => matchesPalette(item, context) && !isNested(item, context)
  )
  if (items.length === 0) return 0
  if (group.title !== '' && group.title !== scopeTitle) {
    rows.push({
      key: `group:${group.key}`,
      kind: 'group',
      label: group.title,
      count: `${items.length}`
    })
  }
  for (const item of items) pushItemRows(rows, item, context)
  return items.length
}

/** Appends the header of `scope` and, when open, its groups or its empty note. */
function pushScopeRows(rows: IPaletteRow[], scope: IPaletteScope, context: IRowContext): void {
  // Bounded: the closed list holds at most the 4 fixed palette scope keys.
  /** True unless the user closed the scope. */
  const open = !context.closed.includes(scope.key)
  /** Parts in the scope before filtering. */
  const total = scope.groups.reduce((sum, group) => sum + group.items.length, 0)
  rows.push({
    key: `scope:${scope.key}`,
    kind: 'scope',
    testId: scope.testId,
    mark: open ? PALETTE_MARKS.open : PALETTE_MARKS.closed,
    label: scope.scopeTitle,
    count: `${total}`,
    open,
    closedAfterToggle: open ? [...context.closed, scope.key] : without(context.closed, scope.key)
  })
  if (!open) return
  /** Parts listed under the scope. */
  let shown = 0
  for (const group of scope.groups) shown += pushGroupRows(rows, group, scope.scopeTitle, context)
  if (shown === 0) rows.push({ key: `empty:${scope.key}`, kind: 'empty', label: scope.emptyLabel })
}

/** Button variant of filter `name` when `active` is the chosen filter. */
function filterVariant(name: IPaletteFilter, active: IPaletteFilter): 'secondary' | 'ghost' {
  return name === active ? 'secondary' : 'ghost'
}

/** Parts palette view model: template rows, filter button styles and labels. */
export function computePaletteView(stores: {
  readonly project: { readonly state: IState | undefined }
  readonly ui: {
    readonly locale: 'en' | 'zh'
    readonly paletteQuery: string
    readonly paletteFilter: IPaletteFilter
    readonly paletteClosed: readonly string[]
    readonly paletteParentChoices: Readonly<Record<string, boolean>>
  }
  readonly palette: IPaletteState
  readonly draft: { readonly page: IPage | undefined; readonly selected: string | undefined }
}) {
  const locale = normalizeUiLocale(stores.ui.locale)
  /** Lowercase search text. */
  const needle = stores.ui.paletteQuery.trim().toLowerCase()
  /** True while a search or filter is on. */
  const flat = needle !== '' || stores.ui.paletteFilter !== 'all'
  /** Palette scopes in this locale. */
  const scopes = computePalette({ project: stores.project, ui: { locale } }).scopes
  /** Rows are built from the palette scopes in this locale. */
  const context: IRowContext = {
    catalog: studioMessages[locale],
    locale,
    closed: stores.ui.paletteClosed,
    openParents: openParentsOf(
      partsOnPath(stores.draft.page?.root, stores.draft.selected),
      stores.ui.paletteParentChoices
    ),
    ...(flat ? NO_NESTING : nestParts(scopes)),
    filter: stores.ui.paletteFilter,
    needle,
    favourites: new Set(stores.palette.favourites),
    recent: new Set(stores.palette.recent)
  }
  /** Template rows in scope order. */
  const rows: IPaletteRow[] = []
  for (const scope of scopes) pushScopeRows(rows, scope, context)
  return {
    rows,
    allVariant: filterVariant('all', context.filter),
    recentVariant: filterVariant('recent', context.filter),
    favsVariant: filterVariant('favs', context.filter),
    recentLabel: `${context.catalog.paletteRecent} (${stores.palette.recent.length})`,
    favsLabel: `${PALETTE_MARKS.favourite} (${stores.palette.favourites.length})`,
    materialMark: PALETTE_MARKS.material
  }
}

export default defineDerive({
  reads: [
    'project.state',
    'ui.locale',
    'ui.paletteQuery',
    'ui.paletteFilter',
    'ui.paletteClosed',
    'ui.paletteParentChoices',
    'draft.page',
    'draft.selected',
    'palette.favourites',
    'palette.recent'
  ],
  compute: 'computePaletteView'
})
