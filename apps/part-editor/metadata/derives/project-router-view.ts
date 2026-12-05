/**
 * Router setting of the opened project: the active router engine and the engines its plugins
 * register, as options of the top bar's router switch (`data-testid="project-router-select"`).
 */
import { defineDerive, normalizeUiLocale } from '@migaia/part-host'
import { RouterEngine } from '@migaia/part-plugin-router/runtime'
import { isProjectReadOnly } from '../helpers/project-access.ts'
import { studioMessages } from '../messages/studio.ts'
import type { IProjectSummary, ISelectOption, IState } from '../types.ts'

/** Localized studio messages of one locale. */
type IStudioCatalog = (typeof studioMessages)[keyof typeof studioMessages]

/** Display name of a router engine; an engine without one shows its registered name. */
function routerLabel(engine: string, catalog: IStudioCatalog): string {
  if (engine === RouterEngine['react-router']) return catalog.routerReactRouter
  if (engine === RouterEngine.tanstack) return catalog.routerTanstack
  return engine
}

/** Router switch view: shown only for an editable project whose plugins offer a choice. */
export function computeProjectRouterView(stores: {
  readonly project: {
    readonly projectId: string
    readonly projects: readonly IProjectSummary[]
    readonly state: IState | undefined
  }
  readonly ui: { readonly locale: 'en' | 'zh' }
}) {
  /** Localized message catalog. */
  const catalog = studioMessages[normalizeUiLocale(stores.ui.locale)]
  /** Engines the project's plugins register. */
  const routers = stores.project.state?.routers ?? []
  /** Options of the router switch. */
  const routerOptions: ISelectOption[] = routers.map((engine) => ({
    value: engine,
    label: routerLabel(engine, catalog)
  }))
  return {
    router: stores.project.state?.router ?? '',
    routerOptions,
    showRouterSelect: routers.length > 1 && !isProjectReadOnly(stores.project)
  }
}

export default defineDerive({
  reads: ['project.projectId', 'project.projects', 'project.state', 'ui.locale'],
  compute: 'computeProjectRouterView'
})
