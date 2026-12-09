/**
 * Executes node structure operations (Move Up/Down, Duplicate, Wrap in Fragment, Multi-Select batch
 * ops) via the shared `POST /__part/edit` command endpoint with automatic fallback to
 * `dev-server.writePage`.
 */
import { defineEffect, normalizeUiLocale } from '@migaia/part-host'
import type { IProjectEffectContext } from '../.generated/project-types.d.ts'
import { landedPage } from '../helpers/landed-page.ts'
import { draftWriteOrder } from '../helpers/draft-write-order.ts'
import { savePendingPage, writeLandedPage } from '../helpers/pending-page.ts'
import { applyLocalFallback, buildEditRequest } from '../helpers/structure-request.ts'
import { studioMessages } from '../messages/studio.ts'
import type { IDraftState } from '../stores/draft.ts'
import type { IProjectState } from '../stores/project.ts'
import type { IUiState } from '../stores/ui.ts'
import type { IState, IWritePageResult } from '../types.ts'
import type { IStructureAction } from '../types-ext.ts'

export default defineEffect({
  run: 'structureOp',
  writes: ['draft', 'project', 'ui'],
  resources: ['dev-server'],
  input: 'studio-action',
  result: 'studio-result'
})

/**
 * Executes a structure toolbar action through `/__part/edit` (falling back to `writePage`) and
 * refreshes Studio state. It runs in the draft write order: it reads the page back from the server
 * and selects the node it made, and a remote reload waits until both are in the draft.
 */
export function structureOp(ctx: IProjectEffectContext<'structure-op'>): Promise<void> {
  return draftWriteOrder.run(() => structureOpNow(ctx))
}

/** Runs the structure action once the writes queued before it ran. */
async function structureOpNow(ctx: IProjectEffectContext<'structure-op'>): Promise<void> {
  const action = ctx.detail as IStructureAction | undefined
  if (!action) return
  const draft = ctx.stores.draft.get() as IDraftState
  const project = ctx.stores.project.get() as IProjectState

  if (action.op === 'toggle-multi-select') {
    ctx.stores.draft.update((d) => {
      const nextMode = !d.multiSelectMode
      const seedIds = nextMode && d.selected ? [d.selected] : []
      return { ...d, multiSelectMode: nextMode, selectedIds: seedIds }
    })
    return
  }
  if (action.op === 'toggle-node-select') {
    const exists = draft.selectedIds.includes(action.nodeId)
    const nextIds = exists
      ? draft.selectedIds.filter((id) => id !== action.nodeId)
      : [...draft.selectedIds, action.nodeId]
    ctx.stores.draft.update((d) => ({ ...d, selectedIds: nextIds }))
    return
  }

  if (!draft.page || !draft.selected) return
  const prevPage = draft.page
  const fallback = applyLocalFallback(draft.page, draft.selected, draft.selectedIds, action)
  const editReq = buildEditRequest(draft.page.id, draft.selected, draft.selectedIds, action)

  ctx.stores.ui.update((u) => ({
    ...u,
    pendingWriteAt: performance.now(),
    writeStatus: {
      phase: 'writing',
      lastWriteMs: (u as unknown as IUiState).writeStatus.lastWriteMs,
      paintMs: undefined
    }
  }))

  let committedViaEdit = false
  /** Refusal of the edit command, reported when no local fallback can apply the action. */
  let editError: string | undefined
  let focusNodeId = fallback?.nextSelected ?? draft.selected
  // Without a local fallback (save as fragment) the edit may remove selected nodes: reset them.
  const nextSelectedIds = fallback?.nextIds ?? []

  await savePendingPage(ctx.resources['dev-server'], project.projectId, prevPage)
  if (editReq) {
    const editRes = (await ctx.resources['dev-server'].runEditCommand({
      project: project.projectId,
      command: editReq.command,
      payload: editReq.payload
    })) as {
      readonly ok: boolean
      readonly error?: string
      readonly affectedIds?: readonly string[]
    }
    editError = editRes.error
    if (editRes.ok) {
      committedViaEdit = true
      if (editRes.affectedIds && editRes.affectedIds.length > 0)
        focusNodeId = editRes.affectedIds[0]
    }
  }

  if (!committedViaEdit) {
    if (!fallback) {
      failStructure(ctx, action, editError)
      return
    }
    const writeRes = (await ctx.resources['dev-server'].writePage({
      project: project.projectId,
      page: fallback.page,
      immediate: true
    })) as IWritePageResult
    if (!writeRes.ok) {
      failStructure(ctx, action, writeRes.error)
      return
    }
  }

  const nextState = (await ctx.resources['dev-server'].getState({
    project: project.projectId
  })) as IState
  /** Page the command stored. */
  const storedPage = nextState.pages.find((p) => p.id === prevPage.id) ?? fallback?.page ?? prevPage
  /** Stored page with the draft edits made while the command ran. */
  const refreshedPage = landedPage(
    prevPage,
    (ctx.stores.draft.get() as IDraftState).page,
    storedPage
  )
  const codeData = (await ctx.resources['dev-server'].getNodeCode({
    project: project.projectId,
    pageId: refreshedPage.id,
    nodeId: focusNodeId
  })) as { readonly metadata?: unknown; readonly code: string }

  ctx.stores.draft.update((d) => ({
    ...d,
    past: [...(d as unknown as IDraftState).past, prevPage],
    future: [],
    page: refreshedPage,
    selected: focusNodeId,
    selectedIds: nextSelectedIds
  }))
  ctx.stores.project.update((s) => ({ ...s, state: nextState, codeData }))
  await writeLandedPage(ctx.resources['dev-server'], project.projectId, refreshedPage, storedPage)
  ctx.stores.ui.update((u) => ({
    ...u,
    // A saved fragment closes its dialog; other structure actions have none.
    ...(action.op === 'save-fragment' ? { fragmentSaveOpen: false } : {}),
    writeStatus: {
      phase: 'saved',
      lastWriteMs: (u as unknown as IUiState).writeStatus.lastWriteMs
    }
  }))
}

/** Text saying a fragment was not saved, in the UI language. */
function fragmentNotSaved(ui: IUiState): string {
  return studioMessages[normalizeUiLocale(ui.locale)].fragmentSaveFailed
}

/**
 * Reports a refused structure action in the write status. A refused fragment save also keeps its
 * dialog open with the reason, or a plain "not saved" when the refusal has none, so the typed names
 * are not lost and the dialog never stays open without saying why.
 */
function failStructure(
  ctx: IProjectEffectContext<'structure-op'>,
  action: IStructureAction,
  error: string | undefined
): void {
  ctx.stores.ui.update((u) => {
    /** UI state before the refusal. */
    const ui = u as unknown as IUiState
    return {
      ...u,
      writeStatus: { phase: 'error', error },
      ...(action.op === 'save-fragment'
        ? { fragmentDraft: { ...ui.fragmentDraft, error: error || fragmentNotSaved(ui) } }
        : {})
    }
  })
}
