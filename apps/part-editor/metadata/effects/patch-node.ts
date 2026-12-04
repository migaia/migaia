/**
 * Applies a structured inspector patch to the selected node and persists via `POST /__part/edit`
 * (for bilingual `i18n-text` edits) or `dev-server.writePage`.
 */
import { defineEffect } from '@migaia/part-host'
import type { IProjectEffectContext } from '../.generated/project-types.d.ts'
import { applyNodePatch } from '../helpers/draft-ops.ts'
import { draftWriteOrder } from '../helpers/draft-write-order.ts'
import { appendHistoryStep } from '../helpers/e4-ops.ts'
import { isUnsavedLayoutPage } from '../helpers/layout-page.ts'
import {
  markPropTextCommitted,
  normalizePropFieldPatch,
  type IPropFieldPatch
} from '../helpers/prop-field-patch.ts'
import type { IDraftState } from '../stores/draft.ts'
import type { IProjectState } from '../stores/project.ts'
import type { IUiState } from '../stores/ui.ts'
import type { INode, INodePatch, IPage, IState, IWritePageResult } from '../types.ts'
import { executeI18nTextCommit } from './apply-i18n-text.ts'

/** Returns a new node tree with `className` updated on `targetId`. */
function patchNodeClassName(node: INode, targetId: string, value: string): INode {
  if (node.id === targetId) {
    const trimmed = value.trim()
    const next = { ...(node as Record<string, unknown>) }
    if (trimmed === '') delete next.className
    else next.className = trimmed
    return next as INode
  }
  if (!node.children || node.children.length === 0) return node
  let changed = false
  const nextChildren = node.children.map((child) => {
    const updated = patchNodeClassName(child, targetId, value)
    if (updated !== child) changed = true
    return updated
  })
  return changed ? { ...node, children: nextChildren } : node
}

/** Applies either a standard `INodePatch` or a `className` patch to `page`. */
function applyPatchOrClassName(
  page: IPage,
  selectedId: string,
  patch: INodePatch | { readonly op: 'className'; readonly value?: string }
): IPage | undefined {
  if (patch.op === 'className') {
    const nextRoot = patchNodeClassName(page.root, selectedId, String(patch.value ?? ''))
    return nextRoot === page.root ? page : { ...page, root: nextRoot }
  }
  return applyNodePatch(page, selectedId, patch)
}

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
  const detail = ctx.detail as INodePatch | IPropFieldPatch | undefined
  if (!detail) return
  /** Node patch, with prop row patches turned into node patches. */
  const patch = normalizePropFieldPatch(detail)
  if (!patch) return
  if (patch.op === 'i18n-text') {
    /** Node the text belongs to, read before the write moves the selection on. */
    const nodeId = (ctx.stores.draft.get() as IDraftState).selected ?? ''
    await executeI18nTextCommit(ctx, patch)
    if (patch.draft === true) {
      ctx.stores.ui.update((u) => ({
        ...u,
        propTextDraft: markPropTextCommitted(
          (u as unknown as IUiState).propTextDraft,
          nodeId,
          patch
        )
      }))
    }
    return
  }
  if (patch.op === 'event-step-move') {
    await draftWriteOrder.run(() => writeNodePatch(ctx, patch))
    return
  }
  await writeNodePatch(ctx, patch)
}

/** Applies `patch` to the selected node of the current draft and writes the page. */
async function writeNodePatch(
  ctx: IProjectEffectContext<'patch-node'>,
  patch: INodePatch
): Promise<void> {
  const draft = ctx.stores.draft.get() as IDraftState
  const project = ctx.stores.project.get() as IProjectState
  if (!draft.page || !draft.selected) return
  const next = applyPatchOrClassName(draft.page, draft.selected, patch)
  if (!next) return

  const prev = draft.page
  const selectedId = draft.selected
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
