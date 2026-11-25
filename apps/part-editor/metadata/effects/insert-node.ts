/**
 * Inserts a dropped part into a container node and persists immediately via `dev-server.writePage`.
 */
import { defineEffect, type IEffectContext } from '@migaia/part-host'
import { applyInsertNode } from '../helpers/draft-ops.ts'
import { buildPartLookup, lookupPart } from '../helpers/tree.ts'
import type { IDraftState } from '../stores/draft.ts'
import type { IProjectState } from '../stores/project.ts'
import type { IUiState } from '../stores/ui.ts'
import type { IState, IWritePageResult } from '../types.ts'

export default defineEffect({
  run: 'insertNode',
  writes: ['draft', 'project', 'ui'],
  resources: ['dev-server']
})

/** Inserts a new part instance into `parentId` (optional free-layout `at` coords). */
export async function insertNode(ctx: IEffectContext): Promise<void> {
  const detail = ctx.detail as
    | { readonly partId: string; readonly parentId: string; readonly at?: { readonly x: number; readonly y: number } }
    | undefined
  if (!detail) return
  const draft = ctx.stores.draft.get() as IDraftState
  const project = ctx.stores.project.get() as IProjectState
  if (!draft.page || !project.state) return
  const partUnit = lookupPart(buildPartLookup(project.state.units), detail.partId)
  if (!partUnit || partUnit.config?.role === 'cell') return

  const res = applyInsertNode(draft.page, partUnit, detail.parentId, detail.at)
  if (!res) return

  const prev = draft.page
  ctx.stores.draft.update((d: IDraftState) => ({
    ...d,
    past: [...d.past, prev],
    future: [],
    page: res.page,
    selected: res.newId,
    dragPart: undefined
  }))
  ctx.stores.ui.update((u: IUiState) => ({
    ...u,
    pendingWriteAt: performance.now(),
    writeStatus: { phase: 'writing', lastWriteMs: u.writeStatus.lastWriteMs, paintMs: undefined }
  }))

  const writeRes = (await ctx.resources['dev-server'].writePage({
    project: project.projectId,
    page: res.page,
    immediate: true
  })) as IWritePageResult
  if (writeRes.coalesced) return

  ctx.stores.ui.update((u: IUiState) => ({
    ...u,
    writeStatus: {
      phase: writeRes.ok ? 'saved' : 'error',
      error: writeRes.error,
      lastWriteMs: writeRes.lastWriteMs ?? u.writeStatus.lastWriteMs,
      paintMs: u.writeStatus.paintMs
    }
  }))
  if (!writeRes.ok) return

  const nextState = (await ctx.resources['dev-server'].getState({ project: project.projectId })) as IState
  const codeData = (await ctx.resources['dev-server'].getNodeCode({
    project: project.projectId,
    pageId: res.page.id,
    nodeId: res.newId
  })) as { readonly metadata?: unknown; readonly code: string }
  ctx.stores.project.update((s: IProjectState) => ({ ...s, state: nextState, codeData }))
}
