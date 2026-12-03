/**
 * Sets one parameter of the selected fragment instance on the instance node; the value merges onto
 * the fragment root when the page expands. A text parameter is written as a message through
 * `set-i18n-text`, so the generated page renders it in the active locale; any other value goes
 * through `set-prop`. Refreshes the draft page and the state.
 */
import { defineEffect } from '@migaia/part-host'
import type { IStudioFragmentParamSet } from '@migaia/part-plugin-studio'
import type { IProjectEffectContext } from '../.generated/project-types.d.ts'
import { appendHistoryStep } from '../helpers/e4-ops.ts'
import { executeI18nTextCommit } from './apply-i18n-text.ts'
import { refreshedPage } from '../helpers/layout-page.ts'
import type { IEditCommandHttpResult } from '../resources/dev-server.ts'
import type { IDraftState } from '../stores/draft.ts'
import type { IProjectState } from '../stores/project.ts'
import type { IUiState } from '../stores/ui.ts'
import type { IState } from '../types.ts'

export default defineEffect({
  run: 'setFragmentParam',
  writes: ['draft', 'project', 'ui'],
  resources: ['dev-server'],
  input: 'studio-action',
  result: 'studio-result'
})

/** Effect entry point for the `set` event of `studio:fragment-params`. */
export async function setFragmentParam(
  ctx: IProjectEffectContext<'set-fragment-param'>
): Promise<void> {
  const detail = ctx.detail as IStudioFragmentParamSet | undefined
  const draft = ctx.stores.draft.get() as IDraftState
  if (!detail?.name || draft.page === undefined || !draft.selected) return
  if (detail.text !== undefined) {
    await executeI18nTextCommit(ctx, { kind: 'prop', name: detail.name, ...detail.text })
    return
  }
  const project = ctx.stores.project.get() as IProjectState
  /** Page before the edit, kept for undo. */
  const prevPage = draft.page
  /** Result of the write. */
  const res = (await ctx.resources['dev-server'].runEditCommand({
    project: project.projectId,
    command: 'set-prop',
    payload: { page: prevPage.id, nodeId: draft.selected, name: detail.name, value: detail.value }
  })) as IEditCommandHttpResult
  ctx.stores.ui.update((u) => ({
    ...u,
    writeStatus: {
      phase: res.ok ? 'saved' : 'error',
      error: res.error,
      lastWriteMs: (u as unknown as IUiState).writeStatus.lastWriteMs
    }
  }))
  if (!res.ok) return
  /** Project state after the write. */
  const nextState = (await ctx.resources['dev-server'].getState({
    project: project.projectId
  })) as IState
  ctx.stores.draft.update((d) => ({
    ...d,
    ...appendHistoryStep(d as unknown as IDraftState, prevPage, null),
    page: refreshedPage(nextState, prevPage.id, prevPage)
  }))
  ctx.stores.project.update((s) => ({ ...s, state: nextState }))
}
