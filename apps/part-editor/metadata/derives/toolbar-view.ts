/**
 * Toolbar view projection: computes open-project options, preview/open URLs,
 * localized tab labels, undo/redo enablement, active page label, and write/paint status.
 */
import { defineDerive } from '@migaia/part-host'
import { partApiUrl } from '../helpers/api-origin.ts'
import { studioMessages } from '../messages/studio.ts'
import type { IPage, IProjectSummary, ISelectOption, IState, IWriteStatus } from '../types.ts'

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
  /** Known projects discovered from `/__part/projects` or `/__part/state`. */
  const knownProjects = project.projects.length > 0 ? project.projects : (project.state?.projects ?? [])
  /** Summary descriptor for the active opened project. */
  const activeProject = knownProjects.find((p) => p.id === projectId)
  /** Real catalog project display title (empty while loading so raw slug never flashes). */
  const rawSlug = projectId.includes('/') ? (projectId.split('/').pop() ?? projectId) : projectId
  const projectTitle =
    project.state === undefined && knownProjects.length === 0
      ? ''
      : activeProject?.title || project.state?.title || rawSlug
  /** True when the opened project is read-only (e.g. Demo tenant viewer). */
  const readOnly = Boolean(project.state?.readOnly || activeProject?.readOnly)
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

  /** Base URL for opening the project standalone; resolves relative `/` against `<localDevOrigin>` in Local mode. */
  const baseUrl = partApiUrl(
    activeProject?.previewUrl ?? project.state?.previewUrl ?? (projectId === 'platform/studio' ? '/editor.html' : '')
  )
  /** Preview iframe URL (adds `?preview=1` recursion guard when self-editing studio). */
  const isStudioTarget = activeProject?.isStudio === true || projectId === 'platform/studio'
  const previewUrl =
    baseUrl.length > 0 && isStudioTarget
      ? `${baseUrl}${baseUrl.includes('?') ? '&' : '?'}preview=1`
      : baseUrl
  /** Localized message catalog for the current UI locale. */
  const catalog = studioMessages[ui.locale] ?? studioMessages.en
  /** Localized right-rail tab items passed to `shadcn:tabs`. */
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
  const ws = ui.writeStatus
  /** Error detail displayed only when a write/publish error occurs (never raw ms timings). */
  const statusDetail = ws.phase === 'error' ? (ws.error ?? catalog.statusError) : ''

  /** Localized label map derived from `studioMessages` for bar, structure, extras, and event controls. */
  const labels = {
    brand: catalog.brand, selectMode: catalog.selectMode, dragMode: catalog.dragMode, gridLabel: catalog.gridLabel,
    freeSnap: catalog.freeSnap, reload: catalog.reload, openApp: catalog.openApp, readOnlyBadge: catalog.readOnlyBadge,
    statusSaving: catalog.statusSaving, statusSaved: catalog.statusSaved, moveUp: catalog.moveUp, moveDown: catalog.moveDown,
    wrapFragment: catalog.wrapFragment, multiSelect: catalog.multiSelect, batchUp: catalog.batchUp, batchDown: catalog.batchDown,
    batchCopy: catalog.batchCopy, batchDelete: catalog.batchDelete, motionTitle: catalog.motionTitle, motionPreset: catalog.motionPreset,
    motionDuration: catalog.motionDuration, motionNone: catalog.motionNone, motionFade: catalog.motionFade, motionSlide: catalog.motionSlide,
    motionScale: catalog.motionScale, hooksTitle: catalog.hooksTitle, hookName: catalog.hookName, hookInterval: catalog.hookInterval,
    formTitle: catalog.formTitle, formModel: catalog.formModel, formEngine: catalog.formEngine, formLeavePrompt: catalog.formLeavePrompt,
    whenTitle: catalog.whenTitle, whenStore: catalog.whenStore, whenField: catalog.whenField, templateTitle: catalog.templateTitle,
    tplRowsStore: catalog.tplRowsStore, tplRowsField: catalog.tplRowsField, tplItemKey: catalog.tplItemKey, tplRowSubscribe: catalog.tplRowSubscribe,
    apply: catalog.apply, addEffect: catalog.addEffect, addSet: catalog.addSet, addNavigate: catalog.addNavigate,
    addPage: catalog.addPage, addModifier: catalog.addModifier
  }

  /** Select options for all pages in the active project (`data-testid="page-switch"`). */
  const pageOptions: ISelectOption[] = (project.state?.pages ?? []).map((p) => ({
    value: p.id,
    label: (p as { readonly title?: string }).title || p.id
  }))
  const pageTitle =
    (draft.page as { readonly title?: string } | undefined)?.title ||
    pageOptions.find((o) => o.value === draft.page?.id)?.label ||
    draft.page?.id ||
    ''

  const problems = (project.state?.error ?? '')
    .split('\n')
    .map((line) => line.trim())
    .filter((line) => line.length > 0)
    .map((message) => ({ message }))

  const pageRoute = (draft.page as { readonly route?: string } | undefined)?.route ?? '/'
  const modelIds = (project.state?.units ?? [])
    .filter((u) => u.kind === 'model')
    .map((u) => u.id)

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
    units: project.state?.units ?? [],
    previewUrl,
    openUrl: baseUrl,
    tabItems,
    themeOptions,
    labels,
    errorText: project.state?.error ?? '',
    problems,
    statusPhase: ws.phase,
    statusDetail,
    lastWriteMs: ws.lastWriteMs,
    paintMs: ws.paintMs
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
