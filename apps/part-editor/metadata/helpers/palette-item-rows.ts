/** Part row of the parts palette: the chip of one part with its star, links and inner parts. */
import { defineHelper } from '@migaia/part-host'
import { studioMessages } from '../messages/studio.ts'
import type { IPaletteItem } from '../types.ts'
import type { IPaletteMatch } from './palette-filter.ts'
import type { IPaletteNesting } from './palette-nesting.ts'

/**
 * Marks the palette shows next to text: a scope header's open or closed state, a part's star, and
 * the material page link. Stable because the palette row and the material link label read them.
 */
export const PALETTE_MARKS = {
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

/** What the part rows of one palette view are built from. */
export type IItemRowContext = IPaletteMatch & {
  readonly catalog: ICatalog
  readonly locale: 'en' | 'zh'
  /** Parents whose inner parts the user opened. */
  readonly openParents: ReadonlySet<string>
} & IPaletteNesting

/** Localized text of a part badge token: `box` for a container, `free` for a free layout part. */
function badgeText(badge: string, catalog: ICatalog): string {
  if (badge === 'box') return catalog.paletteContainer
  if (badge === 'free') return catalog.paletteFree
  return ''
}

/**
 * Row of part `item`: its chip, star, material link and hover preview. `nested` marks a part listed
 * under its parent; `inner` is how many parts are listed under this one (0 for none).
 */
export function itemRow(
  item: IPaletteItem,
  context: IItemRowContext,
  nested: boolean,
  inner: number
): IPaletteRow {
  /** Shown title, or the raw id of an untitled part. */
  const label = item.label ?? item.id
  /** True when the part is starred. */
  const favourite = context.favourites.has(item.id)
  /** Badge text, empty for a plain part. */
  const badge = badgeText(item.badge, context.catalog)
  const { catalog } = context
  /** True when the user opened this part's inner parts. */
  const open = context.openParents.has(item.id)
  return {
    key: `item:${item.id}`,
    kind: 'item',
    id: item.id,
    label,
    mono: item.hasTitle !== true,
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
    nested,
    hasSubParts: inner > 0,
    subOpen: inner > 0 && open,
    subLabel: inner > 0 ? `${open ? PALETTE_MARKS.open : PALETTE_MARKS.closed} ${inner}` : '',
    subAria:
      inner > 0
        ? `${open ? catalog.paletteSubPartsHide : catalog.paletteSubPartsShow} ${label}`
        : '',
    previewUrl: `/__preview/?part-preview=${encodeURIComponent(item.id)}&lang=${context.locale}`
  }
}

export default defineHelper({})
