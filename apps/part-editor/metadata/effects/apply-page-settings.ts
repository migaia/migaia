/**
 * Writes one page settings change from the page settings panel through `POST /__part/edit`: a page
 * field through `set-page`, the title or description as a message through `set-i18n-text` with a
 * page target, and the page-level stores through `set-layer` on the root node. Each change is one
 * undo step; a written page text typed in the panel is marked committed.
 */
import { defineEffect } from '@migaia/part-host'
import type { IPageSettingsChange } from '@migaia/part-plugin-studio'
import type { IProjectEffectContext } from '../.generated/project-types.d.ts'
import { appendHistoryStep } from '../helpers/e4-ops.ts'
import { landedPage } from '../helpers/landed-page.ts'
import { refreshedPage } from '../helpers/layout-page.ts'
import { savePendingPage, writeLandedPage } from '../helpers/pending-page.ts'
import {
  layoutDraftAfterWrite,
  normalizePageSettingsChange,
  routeDraftAfterWrite,
  type IPageSettingsInput
} from '../helpers/page-settings-patch.ts'
import { markTextCommitted } from '../helpers/text-draft.ts'
import type { IEditCommandHttpResult } from '../resources/dev-server.ts'
import type { IDraftState, II18nUndoMeta } from '../stores/draft.ts'
import type { IProjectState } from '../stores/project.ts'
import type { IUiState } from '../stores/ui.ts'
import type { IPage, IState } from '../types.ts'

/** One edit command request. */
type IEditRequest = {
  readonly command: string
  readonly payload: Readonly<Record<string, unknown>>
}

export default defineEffect({
  run: 'applyPageSettings',
  writes: ['draft', 'project', 'ui'],
  resources: ['dev-server'],
  input: 'studio-action',
  result: 'studio-result'
})

/** Edit command for one panel change on `page`. */
function editRequestOf(page: IPage, change: IPageSettingsChange): IEditRequest {
  if (change.op === 'field')
    return {
      command: 'set-page',
      payload: { page: page.id, field: change.field, value: change.value }
    }
  if (change.op === 'text')
    return {
      command: 'set-i18n-text',
      payload: {
        page: page.id,
        target: { kind: 'page', name: change.name },
        values: { zh: change.zh, en: change.en }
      }
    }
  return {
    command: 'set-layer',
    payload: { page: page.id, nodeId: page.root.id, layer: 'stores', value: change.value }
  }
}

/** Undo record of a page text change, so undo restores the catalog values and the binding. */
function textUndoMeta(
  pageId: string,
  change: IPageSettingsChange,
  res: IEditCommandHttpResult
): II18nUndoMeta | null {
  if (change.op !== 'text' || res.messageKey === undefined) return null
  return {
    pageId,
    target: { kind: 'page', name: change.name },
    key: res.messageKey,
    unitId: res.messageUnitId,
    previousValues: res.previousValues ?? {},
    nextValues: { zh: change.zh, en: change.en },
    previousTarget: res.previousTarget
  }
}

/** Runs the edit command of one panel change, then records history and refreshes the page. */
export async function applyPageSettings(
  ctx: IProjectEffectContext<'apply-page-settings'>
): Promise<void> {
  /** Change sent by the panel. */
  const input = ctx.detail as IPageSettingsInput | undefined
  /** Draft before the change. */
  const draft = ctx.stores.draft.get() as IDraftState
  /** Active project. */
  const project = ctx.stores.project.get() as IProjectState
  if (input === undefined || draft.page === undefined) return
  /** Write request of the change, none when it writes nothing. */
  const change = normalizePageSettingsChange(input, draft.page)
  if (change === undefined) return
  /** Page before the change, kept for undo. */
  const prevPage = draft.page
  ctx.stores.ui.update((u) => ({
    ...u,
    pendingWriteAt: performance.now(),
    writeStatus: {
      phase: 'writing',
      lastWriteMs: (u as unknown as IUiState).writeStatus.lastWriteMs,
      paintMs: undefined
    }
  }))
  await savePendingPage(ctx.resources['dev-server'], project.projectId, prevPage)
  /** Edit command result. */
  const res = (await ctx.resources['dev-server'].runEditCommand({
    project: project.projectId,
    ...editRequestOf(prevPage, change)
  })) as IEditCommandHttpResult
  ctx.stores.ui.update((u) => ({
    ...u,
    writeStatus: {
      phase: res.ok ? 'saved' : 'error',
      error: res.error,
      lastWriteMs: (u as unknown as IUiState).writeStatus.lastWriteMs,
      paintMs: (u as unknown as IUiState).writeStatus.paintMs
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
    ...appendHistoryStep(
      d as unknown as IDraftState,
      prevPage,
      textUndoMeta(prevPage.id, change, res)
    ),
    page: landed
  }))
  ctx.stores.project.update((s) => ({ ...s, state: nextState }))
  await writeLandedPage(ctx.resources['dev-server'], project.projectId, landed, stored)
  ctx.stores.ui.update((u) => ({
    ...u,
    pageRouteDraft: routeDraftAfterWrite((u as unknown as IUiState).pageRouteDraft, change),
    layoutParamDraft: layoutDraftAfterWrite((u as unknown as IUiState).layoutParamDraft, change)
  }))
  if (change.op === 'text' && input.op === 'text' && input.draft === true) {
    ctx.stores.ui.update((u) => ({
      ...u,
      pageTextDraft: markTextCommitted(
        (u as unknown as IUiState).pageTextDraft,
        prevPage.id,
        change
      )
    }))
  }
}
