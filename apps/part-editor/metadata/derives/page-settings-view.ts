/**
 * Page settings projection: the page being edited, the catalog values of its title and description,
 * and the project's effects, layouts and stores as localized choices.
 */
import { defineDerive, normalizeUiLocale, resolvePartDisplayInfo } from '@migaia/part-host'
import { layoutIdOfPage } from '../helpers/layout-page.ts'
import { resolveTextValues } from '../helpers/page-title.ts'
import type { IPage, ISelectOption, IState, IUnit } from '../types.ts'

/** Unit kinds offered by the page settings selects. */
const SETTINGS_UNIT_KINDS = {
  effect: 'effect',
  layout: 'layout',
  store: 'store'
} as const

/** Choices per unit kind, filled in one pass over the units. */
type ISettingsChoices = Record<keyof typeof SETTINGS_UNIT_KINDS, ISelectOption[]>

/** Project units as localized choices, grouped by kind in unit order. */
function settingsChoices(units: readonly IUnit[], locale: 'en' | 'zh'): ISettingsChoices {
  /** Choices found so far. */
  const choices: ISettingsChoices = { effect: [], layout: [], store: [] }
  for (const unit of units) {
    if (!Object.hasOwn(SETTINGS_UNIT_KINDS, unit.kind)) continue
    if (unit.origin !== undefined && unit.origin !== 'project') continue
    /** Localized display title of the unit. */
    const label = resolvePartDisplayInfo({ id: unit.id, config: unit.config }, locale).label
    choices[unit.kind as keyof ISettingsChoices].push({ value: unit.id, label })
  }
  return choices
}

/** Content of the `description` meta entry of a page's `document`, if any. */
function descriptionOf(page: Readonly<Record<string, unknown>> | undefined): unknown {
  /** Document head of the page. */
  const doc = page?.document as { readonly meta?: unknown } | undefined
  if (!Array.isArray(doc?.meta)) return undefined
  for (const entry of doc.meta as readonly {
    readonly name?: unknown
    readonly content?: unknown
  }[])
    if (entry.name === 'description') return entry.content
  return undefined
}

/** Derived page settings view model. */
export function computePageSettingsView(stores: {
  readonly draft: { readonly page: IPage | undefined }
  readonly project: { readonly state: IState | undefined }
  readonly ui: { readonly locale: 'en' | 'zh' }
}) {
  /** Page being edited, as stored; none for a layout tree, which has no page fields. */
  const page =
    stores.draft.page === undefined || layoutIdOfPage(stores.draft.page.id) !== ''
      ? undefined
      : (stores.draft.page as Readonly<Record<string, unknown>>)
  /** Scanned project units. */
  const units = (stores.project.state?.units ?? []) as readonly IUnit[]
  /** Choices per unit kind. */
  const choices = settingsChoices(units, normalizeUiLocale(stores.ui.locale))
  return {
    page,
    titleValues: resolveTextValues(page?.title, units),
    descriptionValues: resolveTextValues(descriptionOf(page), units),
    effectOptions: choices.effect,
    layoutOptions: choices.layout,
    storeOptions: choices.store
  }
}

export default defineDerive({
  reads: ['draft.page', 'project.state', 'ui.locale'],
  compute: 'computePageSettingsView'
})
