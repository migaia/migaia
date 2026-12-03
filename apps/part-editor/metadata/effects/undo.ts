/**
 * Reverts the active page draft (and atomic message catalog edits when present) to the previous
 * history entry via `POST /__part/edit` or `dev-server.writePage`.
 */
import { defineEffect } from '@migaia/part-host'
import type { IProjectEffectContext } from '../.generated/project-types.d.ts'
import { isUnsavedLayoutPage, layoutSlotsEdit } from '../helpers/layout-page.ts'
import type { IDraftState, II18nUndoMeta } from '../stores/draft.ts'
import type { IProjectState } from '../stores/project.ts'
import type { IUiState } from '../stores/ui.ts'
import type { IState, IWritePageResult } from '../types.ts'

export default defineEffect({
  run: 'undoDraft',
  writes: ['draft', 'project', 'ui'],
  resources: ['dev-server'],
  input: 'studio-void',
  result: 'studio-void'
})

/** Pops the undo stack, reverts either the i18n message edit or page draft, and refreshes state. */
export async function undoDraft(ctx: IProjectEffectContext<'undo'>): Promise<void> {
  const draft = ctx.stores.draft.get() as IDraftState
  const project = ctx.stores.project.get() as IProjectState
  if (draft.past.length === 0 || !draft.page) return
  const prev = draft.past[draft.past.length - 1]
  const i18nMeta: II18nUndoMeta | null =
    draft.i18nPast.length === draft.past.length
      ? (draft.i18nPast[draft.i18nPast.length - 1] ?? null)
      : null

  ctx.stores.draft.update((d) => {
    const cur = d as unknown as IDraftState
    const nextI18nPast =
      cur.i18nPast.length === cur.past.length ? cur.i18nPast.slice(0, -1) : cur.i18nPast
    return {
      ...d,
      past: cur.past.slice(0, -1),
      i18nPast: nextI18nPast,
      page: prev,
      future: cur.page ? [cur.page, ...cur.future] : cur.future,
      i18nFuture: [i18nMeta, ...cur.i18nFuture]
    }
  })
  // An unsaved layout keeps its history in the draft only.
  if (isUnsavedLayoutPage(draft.page)) return
  ctx.stores.ui.update((u) => ({
    ...u,
    pendingWriteAt: performance.now(),
    writeStatus: {
      phase: 'writing',
      lastWriteMs: (u as unknown as IUiState).writeStatus.lastWriteMs,
      paintMs: undefined
    }
  }))

  let ok = false
  let errorText: string | undefined
  let lastWriteMs: number | undefined
  if (i18nMeta !== null) {
    const res = (await ctx.resources['dev-server'].runEditCommand({
      project: project.projectId,
      command: 'set-i18n-text',
      payload: {
        page: i18nMeta.pageId,
        nodeId: i18nMeta.nodeId,
        target: i18nMeta.target,
        key: i18nMeta.key,
        ...(i18nMeta.unitId ? { unitId: i18nMeta.unitId } : {}),
        values: i18nMeta.previousValues,
        ...(i18nMeta.previousTarget ? { restoreTarget: i18nMeta.previousTarget } : {})
      }
    })) as { readonly ok: boolean; readonly error?: string }
    ok = res.ok
    errorText = res.error
  } else {
    const writeRes = (await ctx.resources['dev-server'].writePage({
      project: project.projectId,
      page: prev,
      immediate: true
    })) as IWritePageResult
    if (writeRes.coalesced) return
    ok = writeRes.ok
    errorText = writeRes.error
    lastWriteMs = writeRes.lastWriteMs
    /** Slot declarations of a saved layout tree, kept equal to the tree just written. */
    const slotsEdit = ok ? layoutSlotsEdit(prev) : undefined
    if (slotsEdit !== undefined) {
      const res = (await ctx.resources['dev-server'].runEditCommand({
        project: project.projectId,
        ...slotsEdit
      })) as { readonly ok: boolean; readonly error?: string }
      ok = res.ok
      errorText = res.error
    }
  }

  ctx.stores.ui.update((u) => ({
    ...u,
    writeStatus: {
      phase: ok ? 'saved' : 'error',
      error: errorText,
      lastWriteMs: lastWriteMs ?? (u as unknown as IUiState).writeStatus.lastWriteMs,
      paintMs: (u as unknown as IUiState).writeStatus.paintMs
    }
  }))
  if (!ok) return

  const nextState = (await ctx.resources['dev-server'].getState({
    project: project.projectId
  })) as IState
  const selectedId = (ctx.stores.draft.get() as IDraftState).selected
  if (selectedId) {
    const codeData = (await ctx.resources['dev-server'].getNodeCode({
      project: project.projectId,
      pageId: prev.id,
      nodeId: selectedId
    })) as { readonly metadata?: unknown; readonly code: string }
    ctx.stores.project.update((s) => ({ ...s, state: nextState, codeData }))
  } else {
    ctx.stores.project.update((s) => ({ ...s, state: nextState }))
  }
}
