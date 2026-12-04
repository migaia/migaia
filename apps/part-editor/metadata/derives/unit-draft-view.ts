/** Data tab unit creator projection: localized kind options and the create button state. */
import { defineDerive, normalizeUiLocale } from '@migaia/part-host'
import { localizeGraphKind } from '../helpers/graph-projection.ts'
import { isProjectReadOnly } from '../helpers/project-access.ts'
import { UNIT_KINDS } from '../helpers/unit-kinds.ts'
import { studioMessages } from '../messages/studio.ts'
import type { IProjectSummary, IState } from '../types.ts'

/** Unit creator view model. */
export function computeUnitDraftView(stores: {
  readonly project: {
    readonly projectId: string
    readonly projects: readonly IProjectSummary[]
    readonly state: IState | undefined
  }
  readonly ui: { readonly unitDraftId: string; readonly locale: 'en' | 'zh' }
}) {
  const { project, ui } = stores
  /** Active normalized UI locale. */
  const locale = normalizeUiLocale(ui.locale)
  /** True when the opened project is read-only. */
  const readOnly = isProjectReadOnly(project)
  return {
    unitKindOptions: UNIT_KINDS.map((kind) => ({
      id: kind,
      label: localizeGraphKind(kind, locale)
    })),
    unitCreateDisabled: readOnly || ui.unitDraftId.trim() === '',
    unitCreateTitle: readOnly ? studioMessages[locale].readOnlyHint : undefined
  }
}

export default defineDerive({
  reads: ['project.projectId', 'project.projects', 'project.state', 'ui.unitDraftId', 'ui.locale'],
  compute: 'computeUnitDraftView'
})
