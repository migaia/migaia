/**
 * Toolbar view projection: computes open-project options, preview/open URLs,
 * localized tab labels, undo/redo enablement, active page label, and write/paint status.
 */
import { defineDerive } from '@migaia/part-host'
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
  /** Known projects discovered from `/__poc/projects` or `/__poc/state`. */
  const knownProjects = project.projects.length > 0 ? project.projects : (project.state?.projects ?? [])
  /** Summary descriptor for the active opened project. */
  const activeProject = knownProjects.find((p) => p.id === projectId)
  /** Select options for the open-project switcher (`data-testid="target-switch"`). */
  const projectOptions: ISelectOption[] =
    knownProjects.length > 0
      ? knownProjects.map((p) => ({ value: p.id, label: p.isStudio ? `${p.id} (self)` : p.id }))
      : [{ value: projectId, label: projectId }]

  /** Base URL for opening the project standalone. */
  const baseUrl = activeProject?.previewUrl ?? project.state?.previewUrl ?? (projectId === 'platform/studio' ? '/editor.html' : '/')
  /** Preview iframe URL (adds `?preview=1` recursion guard when self-editing studio). */
  const isStudioTarget = activeProject?.isStudio === true || projectId === 'platform/studio'
  const previewUrl = isStudioTarget ? `${baseUrl}${baseUrl.includes('?') ? '&' : '?'}preview=1` : baseUrl
  /** Localized message catalog for the current UI locale. */
  const catalog = studioMessages[ui.locale] ?? studioMessages.en
  /** Localized right-rail tab items passed to `shadcn:tabs`. */
  const tabItems: ISelectOption[] = [
    { value: 'inspect', label: catalog.tabInspect },
    { value: 'code', label: catalog.tabCode },
    { value: 'data', label: catalog.tabData },
    { value: 'graph', label: catalog.tabGraph }
  ]

  const ws = ui.writeStatus
  /** Formatted timing or error detail displayed inside the status badge. */
  const statusDetail =
    ws.phase === 'error'
      ? (ws.error ?? 'Write error')
      : ws.phase === 'saved' && ws.lastWriteMs !== undefined
        ? `${ws.lastWriteMs}ms${ws.paintMs !== undefined ? ` · paint ${ws.paintMs}ms` : ''}`
        : ''

  return {
    projectId,
    projectOptions,
    pageId: draft.page?.id ?? '',
    undoDisabled: draft.past.length === 0,
    redoDisabled: draft.future.length === 0,
    units: project.state?.units ?? [],
    previewUrl,
    openUrl: baseUrl,
    tabItems,
    errorText: project.state?.error ?? '',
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
