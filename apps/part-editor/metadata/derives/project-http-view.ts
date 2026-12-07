/**
 * Request controller of the opened project: the `http` Feature in use and the controllers it can
 * switch to, as options of the top bar's switch (`data-testid="project-http-select"`).
 */
import { defineDerive, normalizeUiLocale } from '@migaia/part-host'
import { HttpController, httpLabel } from '../helpers/http-controller.ts'
import { isProjectReadOnly } from '../helpers/project-access.ts'
import { studioMessages } from '../messages/studio.ts'
import type { IProjectSummary, ISelectOption, IState } from '../types.ts'

/** Request controller switch view: shown only for an editable project with a choice. */
export function computeProjectHttpView(stores: {
  readonly project: {
    readonly projectId: string
    readonly projects: readonly IProjectSummary[]
    readonly state: IState | undefined
  }
  readonly ui: { readonly locale: 'en' | 'zh' }
}) {
  /** Localized message catalog. */
  const catalog = studioMessages[normalizeUiLocale(stores.ui.locale)]
  /** Controllers the project can switch to. */
  const features = stores.project.state?.httpFeatures ?? []
  /** Options of the switch. */
  const httpOptions: ISelectOption[] = features.map((name) => ({
    value: name,
    label: httpLabel(name, catalog)
  }))
  return {
    http: stores.project.state?.http ?? HttpController.fetch,
    httpOptions,
    showHttpSelect: features.length > 1 && !isProjectReadOnly(stores.project)
  }
}

export default defineDerive({
  reads: ['project.projectId', 'project.projects', 'project.state', 'ui.locale'],
  compute: 'computeProjectHttpView'
})
