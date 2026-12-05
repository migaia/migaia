/**
 * Toolbar view projection: computes open-project options, preview/open URLs, localized tab labels,
 * undo/redo enablement, active page label, scan errors and write phase.
 */
import { defineDerive, normalizeUiLocale } from '@migaia/part-host'
import { partApiUrl } from '../helpers/api-origin.ts'
import { isProjectReadOnly } from '../helpers/project-access.ts'
import { resolvePageTitle } from '../helpers/page-title.ts'
import { studioMessages } from '../messages/studio.ts'
import type { IPage, IProjectSummary, ISelectOption, IState, IWriteStatus } from '../types.ts'

/**
 * Appends a static page route to the preview base URL (before its query). The root route, a route
 * with parameters (it cannot open without values) and a missing route keep the base unchanged.
 */
function withPageRoute(baseUrl: string, route: string | undefined): string {
  if (baseUrl.length === 0 || route === undefined || route === '/' || /[:*]/.test(route)) {
    return baseUrl
  }
  /** Index of the base query, where the route is inserted. */
  const queryAt = baseUrl.indexOf('?')
  /** Base path without its query. */
  const path = queryAt < 0 ? baseUrl : baseUrl.slice(0, queryAt)
  /** Base query including its `?`, or empty. */
  const query = queryAt < 0 ? '' : baseUrl.slice(queryAt)
  return `${path.replace(/\/+$/, '')}/${route.replace(/^\/+/, '')}${query}`
}

/** Derived toolbar and chrome view model. */
export function computeToolbarView(stores: {
  readonly draft: {
    readonly page: IPage | undefined
    readonly past: readonly IPage[]
    readonly future: readonly IPage[]
  }
  readonly project: {
    readonly projectId: string
    readonly projects: readonly IProjectSummary[]
    readonly state: IState | undefined
  }
  readonly ui: {
    readonly writeStatus: IWriteStatus
    readonly locale: 'en' | 'zh'
  }
}) {
  const { draft, project, ui } = stores
  /** Active project id (`<org>/<name>`). */
  const projectId = project.projectId
  /** Active normalized UI locale. */
  const locale = normalizeUiLocale(ui.locale)
  /** Known projects discovered from `/__part/projects` or `/__part/state`. */
  const knownProjects =
    project.projects.length > 0 ? project.projects : (project.state?.projects ?? [])
  /** Summary descriptor for the active opened project. */
  const activeProject = knownProjects.find((p) => p.id === projectId)
  /** Real catalog project display title (empty while loading so raw slug never flashes). */
  const rawSlug = projectId.includes('/') ? (projectId.split('/').pop() ?? projectId) : projectId
  const projectTitle =
    project.state === undefined && knownProjects.length === 0
      ? ''
      : activeProject?.title || project.state?.title || rawSlug
  /** True when the opened project is read-only (e.g. Demo tenant viewer). */
  const readOnly = isProjectReadOnly(project)
  /** Select options for the open-project switcher (`data-testid="target-switch"`). */
  const projectOptions: ISelectOption[] =
    knownProjects.length > 0
      ? knownProjects.map((p) => ({
          value: p.id,
          label: p.isStudio ? `${p.title || p.project} (self)` : p.title || p.project
        }))
      : projectId.length > 0
        ? [{ value: projectId, label: projectTitle }]
        : []

  /**
   * Base URL for opening the project standalone; resolves relative `/` against `<localDevOrigin>`
   * in Local mode.
   */
  const baseUrl = partApiUrl(
    activeProject?.previewUrl ??
      project.state?.previewUrl ??
      (projectId === 'platform/studio' ? '/editor.html' : '')
  )
  /**
   * Preview iframe URL (adds `?preview=1` recursion guard when self-editing studio + active
   * `lang`).
   */
  const isStudioTarget = activeProject?.isStudio === true || projectId === 'platform/studio'
  /** Preview base followed by the edited page's route, so the frame shows the page being edited. */
  const pageUrl = isStudioTarget
    ? baseUrl
    : withPageRoute(baseUrl, (draft.page as { readonly route?: string } | undefined)?.route)
  const previewSep = pageUrl.includes('?') ? '&' : '?'
  const previewQuery = isStudioTarget ? `preview=1&lang=${locale}` : `lang=${locale}`
  const previewUrl = pageUrl.length > 0 ? `${pageUrl}${previewSep}${previewQuery}` : pageUrl
  /** Localized message catalog for the current UI locale. */
  const catalog = studioMessages[locale]
  /** Localized right-rail tab entries, the rows of the `shadcn:tabs-trigger` template. */
  const tabItems: ISelectOption[] = [
    { value: 'inspect', label: catalog.tabInspect },
    { value: 'code', label: catalog.tabCode },
    { value: 'data', label: catalog.tabData },
    { value: 'graph', label: catalog.tabGraph }
  ]
  /** Localized theme switcher options (`system`, `dark`, `light`). */
  const themeOptions: ISelectOption[] = [
    { value: 'system', label: catalog.themeSystem },
    { value: 'dark', label: catalog.themeDark },
    { value: 'light', label: catalog.themeLight }
  ]
  /** Project units used to resolve `{ $t }` page titles. */
  const stateUnits = project.state?.units ?? []
  /** Select options for all pages in the active project (`data-testid="page-switch"`). */
  const pageOptions: ISelectOption[] = (project.state?.pages ?? []).map((p) => ({
    value: p.id,
    label: resolvePageTitle((p as { readonly title?: unknown }).title, p.id, stateUnits, locale)
  }))
  const pageTitle = resolvePageTitle(
    (draft.page as { readonly title?: unknown } | undefined)?.title,
    pageOptions.find((o) => o.value === draft.page?.id)?.label || draft.page?.id || '',
    stateUnits,
    locale
  )
  const pageRoute = (draft.page as { readonly route?: string } | undefined)?.route ?? '/'
  const modelIds = stateUnits.filter((u) => u.kind === 'model').map((u) => u.id)

  return {
    projectId,
    projectTitle,
    readOnly,
    projectOptions,
    pageId: draft.page?.id ?? '',
    pageTitle,
    pageRoute,
    modelIds,
    pageOptions,
    undoDisabled: readOnly || draft.past.length === 0,
    redoDisabled: readOnly || draft.future.length === 0,
    units: stateUnits,
    previewUrl,
    openUrl: baseUrl,
    tabItems,
    themeOptions,
    errorText: project.state?.error ?? '',
    statusPhase: ui.writeStatus.phase
  }
}

export default defineDerive({
  reads: [
    'draft.page',
    'draft.past',
    'draft.future',
    'project.projectId',
    'project.projects',
    'project.state',
    'ui.writeStatus',
    'ui.locale'
  ],
  compute: 'computeToolbarView'
})
