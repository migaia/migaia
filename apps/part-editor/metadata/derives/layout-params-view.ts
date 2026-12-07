/**
 * Layout values of the page settings panel: one row per prop the picked layout of the page being
 * edited declares, with the value the page passes it and the value typed over it.
 */
import { defineDerive, normalizeUiLocale } from '@migaia/part-host'
import { layoutIdOfPage } from '../helpers/layout-page.ts'
import { layoutParamRows } from '../helpers/layout-params.ts'
import { studioMessages } from '../messages/studio.ts'
import type { ILayoutParamDraft } from '../stores/ui.ts'
import type { IPage, IState, IUnit } from '../types.ts'

/** Derived layout values view model. */
export function computeLayoutParamsView(stores: {
  readonly draft: { readonly page: IPage | undefined }
  readonly project: { readonly state: IState | undefined }
  readonly ui: { readonly locale: 'en' | 'zh'; readonly layoutParamDraft: ILayoutParamDraft }
}) {
  /** Page being edited; none for a layout tree. */
  const page =
    stores.draft.page === undefined || layoutIdOfPage(stores.draft.page.id) !== ''
      ? undefined
      : stores.draft.page
  /** Messages of the UI locale. */
  const catalog = studioMessages[normalizeUiLocale(stores.ui.locale)]
  /** Rows of the layout props. */
  const rows = layoutParamRows(
    page,
    (stores.project.state?.units ?? []) as readonly IUnit[],
    stores.ui.layoutParamDraft,
    { bound: catalog.layoutParamBound, boolean: catalog.layoutParamBoolean }
  )
  return { rows, hasRows: rows.length > 0 }
}

export default defineDerive({
  reads: ['draft.page', 'project.state', 'ui.locale', 'ui.layoutParamDraft'],
  compute: 'computeLayoutParamsView'
})
