/**
 * Parts palette projection: one flat list of scope headers, category headers, part chips and empty
 * notes that the palette row template renders, after the search text, the filter and the closed
 * scopes, plus the filter button styles and labels.
 */
import { defineDerive, normalizeUiLocale } from '@migaia/part-host'
import { matchesPalette, type IPaletteMatch } from '../helpers/palette-filter.ts'
import { without } from '../helpers/palette-lists.ts'
import { studioMessages } from '../messages/studio.ts'
import type { IPaletteState } from '../stores/palette.ts'
import type { IPaletteFilter } from '../stores/ui.ts'
import type { IPaletteItem, IState } from '../types.ts'
import type { IPaletteGroup } from '../types-ext.ts'
import { computePalette } from './palette.ts'

/**
 * Marks the palette shows next to text: a scope header's open or closed state, a part's star, and
 * the material page link. Stable because the palette row and the material link label read them.
 */
const PALETTE_MARKS = {
  open: '▾',
  closed: '▸',
  favourite: '★',
  notFavourite: '☆',
  material: '↗'
} as const

/** Message catalog of one UI locale. */
type ICatalog = (typeof studioMessages)[keyof typeof studioMessages]

/** Kind of a palette row: which row node of the template renders it. */
export type IPaletteRowKind = 'scope' | 'group' | 'item' | 'empty'

/** One row of the palette template; fields a kind does not use are absent. */
export type IPaletteRow = {
  readonly key: string
  readonly kind: IPaletteRowKind
  readonly label: string
} & Readonly<Record<string, unknown>>

/** What the rows of one palette view are built from. */
type IRowContext = IPaletteMatch & {
  readonly catalog: ICatalog
  readonly locale: 'en' | 'zh'
  /** Closed scope keys, as stored. */
  readonly closed: readonly string[]
}

/** One palette scope as `computePalette` lists it. */
type IPaletteScope = ReturnType<typeof computePalette>['scopes'][number]

/** Localized text of a part badge token: `box` for a container, `free` for a free layout part. */
function badgeText(badge: string, catalog: ICatalog): string {
  if (badge === 'box') return catalog.paletteContainer
  if (badge === 'free') return catalog.paletteFree
  return ''
}

/** Row of part `item`: its chip, star, material link and hover preview. */
function itemRow(item: IPaletteItem, context: IRowContext): IPaletteRow {
  /** Shown title, or the raw id of an untitled part. */
  const label = item.label ?? item.id
  /** True when the part is starred. */
  const favourite = context.favourites.has(item.id)
  /** Badge text, empty for a plain part. */
  const badge = badgeText(item.badge, context.catalog)
  const { catalog } = context
  return {
    key: `item:${item.id}`,
    kind: 'item',
    id: item.id,
    label,
    labelVariant: item.hasTitle ? 'inherit' : 'mono',
    hasBadge: badge !== '',
    badgeText: badge,
    favourite,
    favouriteMark: favourite ? PALETTE_MARKS.favourite : PALETTE_MARKS.notFavourite,
    favouriteLabel: `${favourite ? catalog.paletteFavRemove : catalog.paletteFavAdd} ${label}`,
    hasMaterial: Boolean(item.materialUrl),
    materialUrl: item.materialUrl ?? '',
    materialLabel: `${catalog.paletteMaterialDetail} ${label}`,
    hasDescription: Boolean(item.description),
    description: item.description ?? '',
    hasCategory: Boolean(item.category),
    category: item.category ?? '',
    isContainer: Boolean(item.isContainer),
    previewUrl: `/__preview/?part-preview=${encodeURIComponent(item.id)}&lang=${context.locale}`
  }
}

/** Appends the header and parts of `group` that pass the match; returns how many parts passed. */
function pushGroupRows(
  rows: IPaletteRow[],
  group: IPaletteGroup,
  scopeTitle: string,
  context: IRowContext
): number {
  /** Parts of the group that pass the match. */
  const items = group.items.filter((item) => matchesPalette(item, context))
  if (items.length === 0) return 0
  if (group.title !== '' && group.title !== scopeTitle) {
    rows.push({
      key: `group:${group.key}`,
      kind: 'group',
      label: group.title,
      count: `${items.length}`
    })
  }
  for (const item of items) rows.push(itemRow(item, context))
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
  }
  readonly palette: IPaletteState
}) {
  const locale = normalizeUiLocale(stores.ui.locale)
  /** Rows are built from the palette scopes in this locale. */
  const context: IRowContext = {
    catalog: studioMessages[locale],
    locale,
    closed: stores.ui.paletteClosed,
    filter: stores.ui.paletteFilter,
    needle: stores.ui.paletteQuery.trim().toLowerCase(),
    favourites: new Set(stores.palette.favourites),
    recent: new Set(stores.palette.recent)
  }
  /** Template rows in scope order. */
  const rows: IPaletteRow[] = []
  for (const scope of computePalette({ project: stores.project, ui: { locale } }).scopes) {
    pushScopeRows(rows, scope, context)
  }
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
    'palette.favourites',
    'palette.recent'
  ],
  compute: 'computePaletteView'
})
