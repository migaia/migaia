/**
 * Editor top bar projection beyond the toolbar view: the crumbs, the mode, snap and device width
 * segments, why undo, redo, publish and add page are disabled, the problems and sync status, the
 * avatar and its preferences, and the inline add-page form.
 */
import { defineDerive, normalizeUiLocale } from '@migaia/part-host'
import { barSegments } from '../helpers/bar-segments.ts'
import { barProblems, barSync } from '../helpers/bar-status.ts'
import { studioMessages } from '../messages/studio.ts'
import type { IUiState } from '../stores/ui.ts'
import type { IPage, IProjectSummary, IState } from '../types.ts'
import { computeToolbarView } from './toolbar-view.ts'

/** Languages of the avatar menu, each named in its own language. */
const LOCALE_OPTIONS = [
  { value: 'en', label: 'English (EN)' },
  { value: 'zh', label: '简体中文' }
] as const

/** Keyboard marks of the undo, redo and reload tooltips. */
const SHORTCUTS = { undo: '⌘Z', redo: '⇧⌘Z', reload: '⌘R' } as const

/** Reason text when `disabled`, else empty. */
function reason(disabled: boolean, text: string): string {
  return disabled ? text : ''
}

/** First letter of the user, the project or the brand, upper-cased, for the avatar button. */
function avatarInitial(ui: IUiState, projectTitle: string, brand: string): string {
  /** Name the letter is taken from. */
  const name = (ui.userName || ui.userEmail || projectTitle || brand).trim()
  return (name.slice(0, 1) || '?').toUpperCase()
}

/** Editor bar view model. */
export function computeEditorBarView(stores: {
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
  readonly ui: IUiState
}) {
  const { ui } = stores
  /** Toolbar view the bar shares with the rest of the chrome. */
  const bar = computeToolbarView(stores)
  /** Catalog of the UI language. */
  const catalog = studioMessages[normalizeUiLocale(ui.locale)]
  /** Problem rows of the scan errors. */
  const problems = barProblems(bar.errorText, catalog, stores.project.state?.pages ?? [])
  /** Reasons each lockable control is disabled. */
  const reasons = {
    undoReason: reason(bar.undoDisabled, catalog.undoEmpty),
    redoReason: reason(bar.redoDisabled, catalog.redoEmpty),
    publishReason: reason(bar.readOnly, catalog.publishReadOnlyReason),
    addPageReason: reason(bar.readOnly, catalog.addPageReadOnlyReason)
  }
  return {
    readOnly: bar.readOnly,
    showProjectSelect: bar.projectOptions.length > 1,
    showProjectLabel: bar.projectOptions.length <= 1,
    projectLabel: bar.projectTitle || bar.projectId,
    // The page group (with Add page) shows once a project is open, even before its first page.
    showPageBar: bar.projectId !== '',
    showPage: bar.pageId !== '',
    showPageSelect: bar.pageOptions.length > 0,
    showPageLabel: bar.pageId !== '' && bar.pageOptions.length === 0,
    pageLabel: bar.pageTitle || bar.pageId,
    noPageId: bar.pageId === '',
    ...barSegments(ui, catalog),
    ...reasons,
    hasUndoReason: reasons.undoReason !== '',
    hasRedoReason: reasons.redoReason !== '',
    hasPublishReason: reasons.publishReason !== '',
    hasAddPageReason: reasons.addPageReason !== '',
    undoKeys: SHORTCUTS.undo,
    redoKeys: SHORTCUTS.redo,
    reloadKeys: SHORTCUTS.reload,
    hasOpenUrl: bar.openUrl !== '',
    noOpenUrl: bar.openUrl === '',
    ...problems,
    ...barSync(ui.writeStatus, problems.hasProblems, catalog),
    avatarInitial: avatarInitial(ui, bar.projectTitle, catalog.brand),
    hasIdentity: ui.userName !== '' || ui.userEmail !== '',
    hasName: ui.userName !== '',
    hasEmail: ui.userEmail !== '',
    localeOptions: LOCALE_OPTIONS,
    locale: normalizeUiLocale(ui.locale),
    addPageOpen: ui.addPage.open,
    addPageId: ui.addPage.pageId,
    addPageRoute: ui.addPage.route,
    addPageTitle: ui.addPage.title,
    addPageError: ui.addPage.error,
    hasAddPageError: ui.addPage.error !== '',
    addPageBusy: ui.addPage.busy === true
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
    'ui.selectMode',
    'ui.showGrid',
    'ui.deviceWidth',
    'ui.writeStatus',
    'ui.locale',
    'ui.userName',
    'ui.userEmail',
    'ui.addPage'
  ],
  compute: 'computeEditorBarView'
})
