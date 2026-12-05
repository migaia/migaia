/**
 * Project data the layout designer lists: the saved custom layouts for the left rail, the theme
 * spacing steps the gap snaps to, and the pages the saved layout can be applied to ("none" first).
 */
import { defineHelper } from '@migaia/part-host'
import { extractThemeSpacingTokens, type ILayoutGapStep } from '@migaia/part-plugin-studio'
import type { ISelectOption, IState, IUnit } from '../types.ts'
import { resolvePageTitle } from './page-title.ts'

/**
 * Select value standing for "no page" in the apply-to-page select; a select item value cannot be
 * empty, so `designer-apply` maps it back to the empty page id.
 */
export const NO_PAGE = '__none__'

/** Localized title of a layout unit, falling back to its id. */
function layoutTitle(unit: IUnit, locale: 'en' | 'zh'): string {
  /** Unit title as written (`{ zh, en }`). */
  const title = (unit.config as { readonly title?: Readonly<Record<string, unknown>> } | undefined)
    ?.title
  /** Title in the active locale. */
  const text = title?.[locale]
  return typeof text === 'string' && text.trim() !== '' ? text : unit.id
}

/** One saved layout in the left rail list. */
export type ILayoutListItem = {
  readonly id: string
  readonly label: string
  readonly current: string
}

/**
 * Saved layouts that hold a tree, labelled in the active locale; the one with `activeId` is current
 * (`'true'`, as `aria-current` takes it).
 */
export function layoutList(
  state: IState | undefined,
  locale: 'en' | 'zh',
  activeId: string
): ILayoutListItem[] {
  return (state?.units ?? [])
    .filter((unit) => unit.kind === 'layout' && (unit.config as { root?: unknown })?.root)
    .map((unit) => ({
      id: unit.id,
      label: layoutTitle(unit, locale),
      current: String(unit.id === activeId)
    }))
}

/** Theme spacing steps the gap snaps to, in px. */
export function gapSteps(state: IState | undefined): ILayoutGapStep[] {
  return extractThemeSpacingTokens(state?.units).map((option) => ({
    token: option.token,
    px: Number.parseFloat(option.px)
  }))
}

/** Pages offered by the apply-to-page select, after "none", labelled by their titles. */
export function pageOptions(
  state: IState | undefined,
  locale: 'en' | 'zh',
  noneLabel: string
): ISelectOption[] {
  /** Units used to resolve `{ $t }` titles. */
  const units = state?.units ?? []
  return [
    { value: NO_PAGE, label: noneLabel },
    ...(state?.pages ?? []).map((page) => ({
      value: page.id,
      label: resolvePageTitle((page as { readonly title?: unknown }).title, page.id, units, locale)
    }))
  ]
}

export default defineHelper({})
