/**
 * Sets one parameter of the selected fragment instance on the instance node; the value merges onto
 * the fragment root when the page expands. A text parameter is written as a message through
 * `set-i18n-text`, so the generated page renders it in the active locale; any other value goes
 * through `set-prop`. Refreshes the draft page and the state.
 */
import { defineEffect } from '@migaia/part-host'
import type { IFragmentParamRow } from '@migaia/part-plugin-studio'
import type { IProjectEffectContext } from '../.generated/project-types.d.ts'
import { appendHistoryStep } from '../helpers/e4-ops.ts'
import {
  fragmentParamCommit,
  withoutParamDrafts,
  type IFragmentParamSet
} from '../helpers/fragment-param-commit.ts'
import { executeI18nTextCommit } from './apply-i18n-text.ts'
import { landedPage } from '../helpers/landed-page.ts'
import { refreshedPage } from '../helpers/layout-page.ts'
import { savePendingPage, writeLandedPage } from '../helpers/pending-page.ts'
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

/**
 * Commits the drafts of one parameter when its field is left. `detail` carries the parameter's
 * saved values; drafts that match them write nothing. The drafts are dropped after the write, so
 * the field keeps the typed text until the refreshed value replaces it; a write that throws or is
 * refused keeps them for the next try.
 */
export async function setFragmentParam(
  ctx: IProjectEffectContext<'set-fragment-param'>
): Promise<void> {
  /** Saved values of the parameter whose field was left. */
  const saved = ctx.detail as IFragmentParamRow | undefined
  const draft = ctx.stores.draft.get() as IDraftState
  if (!saved?.name || draft.page === undefined || !draft.selected) return
  /** Selected fragment instance. */
  const nodeId = draft.selected
  /** Drafts when the field was left. */
  const committed = (ctx.stores.ui.get() as IUiState).fragmentParamDrafts
  /** Value to write, if the drafts changed the parameter. */
  const detail = fragmentParamCommit(nodeId, saved, committed)
  if (detail !== undefined) await writeFragmentParam(ctx, draft, detail)
  // A refused write keeps the typed text, so the field still shows it and the next leave retries.
  if (detail !== undefined && (ctx.stores.ui.get() as IUiState).writeStatus.phase === 'error')
    return
  ctx.stores.ui.update((u) => ({
    ...u,
    fragmentParamDrafts: withoutParamDrafts(
      (u as IUiState).fragmentParamDrafts,
      committed,
      nodeId,
      saved.name
    )
  }))
}

/** Writes `detail` on the selected instance of `draft` and refreshes the draft page and state. */
async function writeFragmentParam(
  ctx: IProjectEffectContext<'set-fragment-param'>,
  draft: IDraftState,
  detail: IFragmentParamSet
): Promise<void> {
  if (draft.page === undefined || !draft.selected) return
  if (detail.text !== undefined) {
    await executeI18nTextCommit(ctx, { kind: 'prop', name: detail.name, ...detail.text })
    return
  }
  const project = ctx.stores.project.get() as IProjectState
  /** Page before the edit, kept for undo. */
  const prevPage = draft.page
  await savePendingPage(ctx.resources['dev-server'], project.projectId, prevPage)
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
  /** Page the command stored. */
  const stored = refreshedPage(nextState, prevPage.id, prevPage)
  /** Stored page with the draft edits made while the command ran. */
  const landed = landedPage(prevPage, (ctx.stores.draft.get() as IDraftState).page, stored)
  ctx.stores.draft.update((d) => ({
    ...d,
    ...appendHistoryStep(d as unknown as IDraftState, prevPage, null),
    page: landed
  }))
  ctx.stores.project.update((s) => ({ ...s, state: nextState }))
  await writeLandedPage(ctx.resources['dev-server'], project.projectId, landed, stored)
}
