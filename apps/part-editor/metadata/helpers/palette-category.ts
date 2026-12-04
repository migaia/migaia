/** Pure localized category heading lookup for scanned palette part units. */
import { defineHelper } from '@migaia/part-host'
import type { studioMessages } from '../messages/studio.ts'

/** Message catalog keys for palette category headings. */
type ICategoryMsgKey =
  | 'catLayout'
  | 'catForm'
  | 'catDisplay'
  | 'catNav'
  | 'catOverlay'
  | 'catFeedback'
  | 'catChart'
  | 'catMotion'
  | 'catTypography'
  | 'catMenu'
  | 'catCommerce'

/** Maps raw category ids to `studioMessages` keys. */
const CATEGORY_KEYS: Readonly<Record<string, ICategoryMsgKey>> = {
  layout: 'catLayout',
  form: 'catForm',
  forms: 'catForm',
  input: 'catForm',
  display: 'catDisplay',
  data: 'catDisplay',
  navigation: 'catNav',
  overlay: 'catOverlay',
  disclosure: 'catOverlay',
  feedback: 'catFeedback',
  chart: 'catChart',
  graphics: 'catChart',
  motion: 'catMotion',
  typography: 'catTypography',
  menu: 'catMenu',
  commerce: 'catCommerce',
  'table-cell': 'catForm'
}

/** Resolves a localized palette category heading for a scanned part unit. */
export function resolvePaletteCategory(
  rawCat: string,
  displayCategory: string,
  catalog: (typeof studioMessages)['en'] | (typeof studioMessages)['zh']
): string {
  const mappedKey = CATEGORY_KEYS[rawCat]
  if (mappedKey !== undefined) return catalog[mappedKey]
  return displayCategory.length > 0 ? displayCategory : catalog.catDisplay
}

export default defineHelper({})
