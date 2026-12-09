/**
 * Applies a structured inspector patch to the selected node and persists via `POST /__part/edit`
 * (for bilingual `i18n-text` edits) or `dev-server.writePage`.
 */
import { defineEffect } from '@migaia/part-host'
import type { IProjectEffectContext } from '../.generated/project-types.d.ts'
import {
  draftWriteOrder,
  writeTargetOf,
  type IDraftWriteTarget
} from '../helpers/draft-write-order.ts'
import { appendHistoryStep } from '../helpers/e4-ops.ts'
import { applyPatchOrClassName } from '../helpers/class-name-patch.ts'
import {
  isExtrasApply,
  selectedExtrasPatch,
  withoutSectionDraft,
  type IExtrasApply
} from '../helpers/extras-apply.ts'
import { isUnsavedLayoutPage } from '../helpers/layout-page.ts'
import { normalizePropFieldPatch, type IPropFieldPatch } from '../helpers/prop-field-patch.ts'
import { normalizeStepEdit } from '../helpers/step-edit.ts'
import { isStepEdit, type IStepEdit } from '../helpers/step-edit-ops.ts'
import { firstUnitIds, markDraftCommitted, stepEditUi } from '../helpers/step-edit-ui.ts'
import { chainOf, locate } from '../helpers/tree.ts'
import type { IDraftState } from '../stores/draft.ts'
import type { IProjectState } from '../stores/project.ts'
import type { IUiState } from '../stores/ui.ts'
import type { INodePatch, IState, IWritePageResult } from '../types.ts'
import { executeI18nTextCommit } from './apply-i18n-text.ts'

export default defineEffect({
  run: 'patchNode',
  writes: ['draft', 'project', 'ui'],
  resources: ['dev-server'],
  input: 'studio-action',
  result: 'studio-result'
})

/**
 * Applies an inspector patch, writes via `/__part/edit` or `dev-server`, and syncs state + code. A
 * step move runs in the draft write order, so it reads the page after the step texts queued before
 * it.
 */
export async function patchNode(ctx: IProjectEffectContext<'patch-node'>): Promise<void> {
  const detail = ctx.detail as INodePatch | IPropFieldPatch | IStepEdit | IExtrasApply | undefined
  if (!detail) return
  if (isExtrasApply(detail)) {
    const draft = ctx.stores.draft.get() as IDraftState
    /** Layer patch of the section. */
    const patch =
      draft.page && draft.selected
        ? selectedExtrasPatch(draft.page, draft.selected, ctx.stores.ui.get() as never, detail)
        : undefined
    if (!patch) return
    /** Write started; it updates the draft page before it waits for the server. */
    const writing = writeNodePatch(ctx, patch)
    ctx.stores.ui.update(
      (u) => withoutSectionDraft(u as unknown as IUiState, detail.section) as never
    )
    await writing
    return
  }
  if (isStepEdit(detail)) {
    /** Node the step belongs to, read before the queue lets the selection move on. */
    const target = writeTargetOf(ctx.stores.draft.get() as IDraftState)
    if (target !== undefined) await draftWriteOrder.run(() => writeStepEdit(ctx, detail, target))
    return
  }
  /** Node patch, with prop row patches turned into node patches. */
  const patch = normalizePropFieldPatch(detail)
  if (!patch) return
  if (patch.op === 'i18n-text') {
    /** Node the text belongs to, read before the write moves the selection on. */
    const nodeId = (ctx.stores.draft.get() as IDraftState).selected ?? ''
    await executeI18nTextCommit(ctx, patch)
    if (patch.draft === true)
      ctx.stores.ui.update((u) => markDraftCommitted(u as unknown as IUiState, nodeId, patch))
    return
  }
  if (patch.op === 'event-step-move') {
    /** Node whose steps move, read before the queue lets the selection move on. */
    const target = writeTargetOf(ctx.stores.draft.get() as IDraftState)
    if (target !== undefined) await draftWriteOrder.run(() => writeNodePatch(ctx, patch, target))
    return
  }
  await writeNodePatch(ctx, patch)
}

/**
 * Writes step edit `edit` on the selected node: the chain is read from the page as it is once the
 * writes queued before it ran, so a step text committed just before is kept.
 */
async function writeStepEdit(
  ctx: IProjectEffectContext<'patch-node'>,
  edit: IStepEdit,
  target: IDraftWriteTarget
): Promise<void> {
  const draft = ctx.stores.draft.get() as IDraftState
  const project = ctx.stores.project.get() as IProjectState
  if (draft.page?.id !== target.pageId) return
  /** Chain stored for the edited event. */
  const stored = locate(draft.page.root, target.nodeId)?.node.on?.[edit.event]
  /** Node patch of the edit. */
  const patch = normalizeStepEdit(
    edit,
    stored ? chainOf(stored) : undefined,
    firstUnitIds(project.state)
  )
  /** Write started; it updates the draft page before it waits for the server. */
  const writing = patch === undefined ? undefined : writeNodePatch(ctx, patch, target)
  ctx.stores.ui.update(
    (u) => stepEditUi(u as unknown as IUiState, edit, target.nodeId, patch) as never
  )
  await writing
}

/**
 * Applies `patch` to node `target` of the current draft, the selected node without one, and writes
 * the page. A queued edit passes its target; it does nothing when the draft shows another page.
 */
async function writeNodePatch(
  ctx: IProjectEffectContext<'patch-node'>,
  patch: INodePatch,
  target?: IDraftWriteTarget
): Promise<void> {
  const draft = ctx.stores.draft.get() as IDraftState
  const project = ctx.stores.project.get() as IProjectState
  /** Node the patch edits. */
  const selectedId = target?.nodeId ?? draft.selected
  if (!draft.page || selectedId === undefined) return
  if (target !== undefined && draft.page.id !== target.pageId) return
  const next = applyPatchOrClassName(draft.page, selectedId, patch)
  if (!next) return

  const prev = draft.page
  ctx.stores.draft.update((d) => ({
    ...d,
    ...appendHistoryStep(d as unknown as IDraftState, prev, null),
    page: next
  }))
  // An unsaved layout keeps its edits in the draft until the designer saves it.
  if (isUnsavedLayoutPage(prev)) return
  ctx.stores.ui.update((u) => ({
    ...u,
    pendingWriteAt: performance.now(),
    writeStatus: {
      phase: 'writing',
      lastWriteMs: (u as unknown as IUiState).writeStatus.lastWriteMs,
      paintMs: undefined
    }
  }))

  const result = (await ctx.resources['dev-server'].writePage({
    project: project.projectId,
    page: next,
    immediate: patch.immediate === true
  })) as IWritePageResult
  if (result.coalesced) return

  ctx.stores.ui.update((u) => ({
    ...u,
    writeStatus: {
      phase: result.ok ? 'saved' : 'error',
      error: result.error,
      lastWriteMs: result.lastWriteMs ?? (u as unknown as IUiState).writeStatus.lastWriteMs,
      paintMs: (u as unknown as IUiState).writeStatus.paintMs
    }
  }))
  if (!result.ok) return

  const nextState = (await ctx.resources['dev-server'].getState({
    project: project.projectId
  })) as IState
  const codeData = (await ctx.resources['dev-server'].getNodeCode({
    project: project.projectId,
    pageId: next.id,
    nodeId: selectedId
  })) as { readonly metadata?: unknown; readonly code: string }
  ctx.stores.project.update((s) => ({ ...s, state: nextState, codeData }))
}
