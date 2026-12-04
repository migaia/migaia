/**
 * Page settings projection: the route of the page being edited with its parameters, the title and
 * description texts (typed drafts included), the guards, on-mount effect and layout with their
 * localized choices, the page-level stores, the page metadata and the read-only lock.
 */
import { defineDerive, normalizeUiLocale, resolvePartDisplayInfo } from '@migaia/part-host'
import { PAGE_SETTINGS_NONE, pageMetadataJson, routeParams } from '@migaia/part-plugin-studio'
import { layoutIdOfPage } from '../helpers/layout-page.ts'
import { pageStoreIds } from '../helpers/page-settings-patch.ts'
import { resolveTextValues } from '../helpers/page-title.ts'
import { isProjectReadOnly } from '../helpers/project-access.ts'
import { draftTextValues } from '../helpers/text-draft.ts'
import { studioMessages } from '../messages/studio.ts'
import type { IPageRouteDraft, ITextDraft } from '../stores/ui.ts'
import type { IPage, IProjectSummary, ISelectOption, IState, IUnit } from '../types.ts'

/** Mark of a store row's remove button. */
const REMOVE_MARK = '×'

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

/** String value of page field `field`, or undefined when it is not a non-empty string. */
function stringField(page: Readonly<Record<string, unknown>> | undefined, field: string) {
  /** Raw field value. */
  const value = page?.[field]
  return typeof value === 'string' && value.length > 0 ? value : undefined
}

/**
 * Select choices of page fields: the none choice, then `options`, then each value in `current` that
 * no option has (a unit removed since), so the selects can still show it.
 */
function fieldChoices(
  options: readonly ISelectOption[],
  none: string,
  current: readonly (string | undefined)[]
) {
  /** Choices in picker order. */
  const choices: ISelectOption[] = [{ value: PAGE_SETTINGS_NONE, label: none }, ...options]
  /** Values with a choice. */
  const offered = new Set(choices.map((choice) => choice.value))
  // Bounded: `current` holds the at most 3 page fields that share one choice list.
  for (const value of current) {
    if (value === undefined || offered.has(value)) continue
    offered.add(value)
    choices.push({ value, label: value })
  }
  return choices
}

/** Store rows of `ids`, labeled by their store choice, and the choices not listed yet. */
function storeRows(ids: readonly string[], options: readonly ISelectOption[], remove: string) {
  /** Store labels by id. */
  const labels = new Map(options.map((option) => [option.value, option.label]))
  /** Listed store ids. */
  const listed = new Set(ids)
  return {
    stores: ids.map((id) => {
      /** Display label of the store. */
      const label = labels.get(id) ?? id
      return { key: id, id, label, removeLabel: `${remove} ${label}` }
    }),
    storeAddChoices: options.filter((option) => !listed.has(option.value))
  }
}

/** Derived page settings view model. */
export function computePageSettingsView(stores: {
  readonly draft: { readonly page: IPage | undefined }
  readonly project: {
    readonly projectId: string
    readonly projects: readonly IProjectSummary[]
    readonly state: IState | undefined
  }
  readonly ui: {
    readonly locale: 'en' | 'zh'
    readonly pageRouteDraft: IPageRouteDraft
    readonly pageTextDraft: ITextDraft
  }
}) {
  /** Page being edited; none for a layout tree, which has no page fields. */
  const page =
    stores.draft.page === undefined || layoutIdOfPage(stores.draft.page.id) !== ''
      ? undefined
      : stores.draft.page
  /** Page fields as stored. */
  const fields = page as Readonly<Record<string, unknown>> | undefined
  /** Scanned project units. */
  const units = (stores.project.state?.units ?? []) as readonly IUnit[]
  /** UI locale of the labels. */
  const locale = normalizeUiLocale(stores.ui.locale)
  /** Messages of the UI locale. */
  const catalog = studioMessages[locale]
  /** Choices per unit kind. */
  const choices = settingsChoices(units, locale)
  /** Page id, empty without a page. */
  const pageId = page?.id ?? ''
  /** Committed route. */
  const route = stringField(fields, 'route') ?? ''
  /** Typed route, shown while it was typed over the committed route of this page. */
  const typed = stores.ui.pageRouteDraft
  /** Route the input shows. */
  const routeValue = typed.pageId === pageId && typed.base === route ? typed.text : route
  /** Title texts, typed draft included. */
  const title = draftTextValues(
    stores.ui.pageTextDraft,
    pageId,
    'title',
    resolveTextValues(fields?.title, units)
  )
  /** Description texts, typed draft included. */
  const description = draftTextValues(
    stores.ui.pageTextDraft,
    pageId,
    'description',
    resolveTextValues(descriptionOf(fields), units)
  )
  /** Fields picked from units; bounded by the four field names. */
  const [guard, leaveGuard, onMount, layout] = ['guard', 'leaveGuard', 'onMount', 'layout'].map(
    (field) => stringField(fields, field)
  )
  return {
    hasPage: page !== undefined,
    readOnly: page === undefined || isProjectReadOnly(stores.project),
    pageId,
    route,
    routeValue,
    routeParams: routeParams(route).map((name) => ({ key: name, name })),
    titleZh: title.zh,
    titleEn: title.en,
    titleChanged: title.changed,
    descriptionZh: description.zh,
    descriptionEn: description.en,
    descriptionChanged: description.changed,
    guard: guard ?? PAGE_SETTINGS_NONE,
    leaveGuard: leaveGuard ?? PAGE_SETTINGS_NONE,
    onMount: onMount ?? PAGE_SETTINGS_NONE,
    layout: layout ?? PAGE_SETTINGS_NONE,
    effectChoices: fieldChoices(choices.effect, catalog.settingsNone, [guard, leaveGuard, onMount]),
    layoutChoices: fieldChoices(choices.layout, catalog.settingsNone, [layout]),
    ...storeRows(
      page === undefined ? [] : pageStoreIds(page),
      choices.store,
      catalog.pageStoreRemove
    ),
    removeMark: REMOVE_MARK,
    metadataJson: pageMetadataJson(fields)
  }
}

export default defineDerive({
  reads: [
    'draft.page',
    'project.projectId',
    'project.projects',
    'project.state',
    'ui.locale',
    'ui.pageRouteDraft',
    'ui.pageTextDraft'
  ],
  compute: 'computePageSettingsView'
})
