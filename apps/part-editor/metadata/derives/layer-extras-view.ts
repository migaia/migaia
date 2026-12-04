/**
 * Inspector layer extras projection: the motion, hook, form, visibility and list template sections
 * of the selected node, with the draft typed for that node over its stored values, plus the
 * read-only lock and the reason shown on the apply buttons.
 */
import { defineDerive, normalizeUiLocale } from '@migaia/part-host'
import { shownExtrasFields } from '../helpers/extras-fields.ts'
import { extrasSections } from '../helpers/extras-sections.ts'
import { isProjectReadOnly } from '../helpers/project-access.ts'
import { locate } from '../helpers/tree.ts'
import { studioMessages } from '../messages/studio.ts'
import type { IExtrasDraft } from '../stores/ui.ts'
import type { IPage, IProjectSummary, IState } from '../types.ts'

/** Layer extras view model. */
export function computeLayerExtrasView(stores: {
  readonly draft: { readonly page: IPage | undefined; readonly selected: string | undefined }
  readonly project: {
    readonly projectId: string
    readonly projects: readonly IProjectSummary[]
    readonly state: IState | undefined
  }
  readonly ui: { readonly locale: 'en' | 'zh'; readonly extrasDraft: IExtrasDraft }
}) {
  /** Read-only lock of the opened project. */
  const readOnly = isProjectReadOnly(stores.project)
  /** Catalog of the UI language. */
  const catalog = studioMessages[normalizeUiLocale(stores.ui.locale)]
  /** Reason shown on the apply buttons of a read-only project. */
  const applyTitle = readOnly ? catalog.readOnlyHint : undefined
  const { page, selected } = stores.draft
  /** Selected node. */
  const node = page && selected ? locate(page.root, selected)?.node : undefined
  if (!node) return { visible: false, readOnly, applyTitle, sections: [] }
  return {
    visible: true,
    readOnly,
    applyTitle,
    sections: extrasSections(shownExtrasFields(node, stores.ui.extrasDraft), catalog)
  }
}

export default defineDerive({
  reads: [
    'draft.page',
    'draft.selected',
    'project.projectId',
    'project.projects',
    'project.state',
    'ui.locale',
    'ui.extrasDraft'
  ],
  compute: 'computeLayerExtrasView'
})
