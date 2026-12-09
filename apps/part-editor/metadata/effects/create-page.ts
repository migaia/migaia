/**
 * Creates the page drafted in the top bar's add-page form (`POST /__part/page`) and switches the
 * active editor draft to it. An id that is not kebab case keeps the form open with its error.
 */
import { defineEffect, normalizeUiLocale } from '@migaia/part-host'
import type { IProjectEffectContext } from '../.generated/project-types.d.ts'
import { PAGE_ID_PATTERN, submittedRoute } from '../helpers/add-page-draft.ts'
import { withToast } from '../helpers/editor-toast.ts'
import { isProjectReadOnly } from '../helpers/project-access.ts'
import { refusedText } from '../helpers/refused-text.ts'
import { studioMessages } from '../messages/studio.ts'
import type { IProjectState } from '../stores/project.ts'
import type { IUiState } from '../stores/ui.ts'
import type { IState } from '../types.ts'

export default defineEffect({
  run: 'createPage',
  reads: ['ui'],
  writes: ['draft', 'project', 'ui'],
  resources: ['dev-server'],
  input: 'studio-action',
  result: 'studio-result'
})

/** Creates the drafted kebab-case page, closes the form and refreshes project state. */
export async function createPage(ctx: IProjectEffectContext<'create-page'>): Promise<void> {
  /** Opened project. */
  const project = ctx.stores.project.get() as IProjectState
  if (isProjectReadOnly(project)) return
  /** UI state holding the form draft and the locale. */
  const ui = ctx.stores.ui.get() as unknown as IUiState
  /** Drafted page id without surrounding spaces. */
  const rawId = ui.addPage.pageId.trim()
  if (ui.addPage.busy === true) return
  if (!PAGE_ID_PATTERN.test(rawId)) {
    /** Hint in the UI language. */
    const error = studioMessages[normalizeUiLocale(ui.locale)].addPageIdHint
    ctx.stores.ui.update((u) => ({
      ...u,
      addPage: { ...(u as unknown as IUiState).addPage, error }
    }))
    return
  }
  ctx.stores.ui.update((u) => ({
    ...u,
    addPage: { ...(u as unknown as IUiState).addPage, busy: true }
  }))
  /** Server answer to the creation request. */
  const res = (await ctx.resources['dev-server'].createPage({
    project: project.projectId,
    id: rawId,
    route: submittedRoute(ui.addPage, rawId),
    title: ui.addPage.title.trim() || rawId
  } as never)) as { readonly ok: boolean; readonly id?: string; readonly error?: string }
  /** Texts in the UI language. */
  const catalog = studioMessages[normalizeUiLocale(ui.locale)]
  if (!res.ok) {
    /** Why the page was not created, shown in the still open form. */
    const error = refusedText(catalog, catalog.errCreatePage, res.error ?? rawId)
    ctx.stores.ui.update((u) => ({
      ...u,
      addPage: { ...(u as unknown as IUiState).addPage, open: true, busy: false, error }
    }))
    return
  }
  /** Project state rescanned with the new page. */
  const nextState = (await ctx.resources['dev-server'].getState({
    project: project.projectId
  })) as IState
  /** The created page, else the project's first page. */
  const created = nextState.pages.find((p) => p.id === (res.id ?? rawId)) ?? nextState.pages[0]
  ctx.stores.project.update((s) => ({ ...s, state: nextState }))
  if (created) {
    ctx.stores.draft.update((d) => ({
      ...d,
      page: created,
      selected: created.root.id,
      past: [],
      future: []
    }))
  }
  ctx.stores.ui.update((u) =>
    withToast(
      {
        ...u,
        addPage: { ...(u as unknown as IUiState).addPage, open: false, busy: false, error: '' },
        writeStatus: { phase: 'saved' }
      },
      'ok',
      `${catalog.toastPageCreated} ${res.id ?? rawId}`
    )
  )
}
