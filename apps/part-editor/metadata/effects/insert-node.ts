/**
 * Inserts a dropped part into a container node and persists immediately via `dev-server.writePage`.
 */
import { defineEffect } from '@migaia/part-host'
import type { IProjectEffectContext } from '../.generated/project-types.d.ts'
import { applyInsertNode } from '../helpers/draft-ops.ts'
import { buildPartLookup, locate, lookupPart } from '../helpers/tree.ts'
import type { IDraftState } from '../stores/draft.ts'
import type { IProjectState } from '../stores/project.ts'
import type { IUiState } from '../stores/ui.ts'
import type { IState, IWritePageResult } from '../types.ts'

export default defineEffect({
  run: 'insertNode',
  writes: ['draft', 'project', 'ui'],
  resources: ['dev-server'],
  input: 'studio-action',
  result: 'studio-result'
})

/** Inserts a new part instance into `parentId` (optional free-layout `at` coords). */
export async function insertNode(ctx: IProjectEffectContext<'insert-node'>): Promise<void> {
  const detail = ctx.detail as
    | { readonly partId: string; readonly parentId: string; readonly at?: { readonly x: number; readonly y: number } }
    | undefined
  if (!detail) return
  const draft = ctx.stores.draft.get() as IDraftState
  const project = ctx.stores.project.get() as IProjectState
  if (!draft.page || !project.state) return
  const partLookup = buildPartLookup(project.state.units)
  const partUnit = lookupPart(partLookup, detail.partId)
  if (!partUnit || partUnit.config?.role === 'cell') return

  /** Safe container fallback: if target node is not a container, insert into its parent container or page root. */
  const locatedTarget = locate(draft.page.root, detail.parentId)
  const targetPart = locatedTarget ? lookupPart(partLookup, locatedTarget.node.part) : undefined
  const resolvedParentId =
    targetPart?.config?.container === true
      ? detail.parentId
      : (locatedTarget?.parent?.id ?? draft.page.root.id)

  const res = applyInsertNode(draft.page, partUnit, resolvedParentId, detail.at)
  if (!res) return

  const prev = draft.page
  ctx.stores.draft.update((d) => ({
    ...d,
    past: [...(d as unknown as IDraftState).past, prev],
    future: [],
    page: res.page,
    selected: res.newId,
    dragPart: undefined
  }))
  ctx.stores.ui.update((u) => ({
    ...u,
    pendingWriteAt: performance.now(),
    writeStatus: { phase: 'writing', lastWriteMs: (u as unknown as IUiState).writeStatus.lastWriteMs, paintMs: undefined }
  }))

  const writeRes = (await ctx.resources['dev-server'].writePage({
    project: project.projectId,
    page: res.page,
    immediate: true
  })) as IWritePageResult
  if (writeRes.coalesced) return

  ctx.stores.ui.update((u) => ({
    ...u,
    ...(writeRes.ok ? { frameKey: Number((u as unknown as IUiState).frameKey ?? 0) + 1 } : {}),
    writeStatus: {
      phase: writeRes.ok ? 'saved' : 'error',
      error: writeRes.error,
      lastWriteMs: writeRes.lastWriteMs ?? (u as unknown as IUiState).writeStatus.lastWriteMs,
      paintMs: (u as unknown as IUiState).writeStatus.paintMs
    }
  }))
  if (!writeRes.ok) return

  const nextState = (await ctx.resources['dev-server'].getState({ project: project.projectId })) as IState
  const codeData = (await ctx.resources['dev-server'].getNodeCode({
    project: project.projectId,
    pageId: res.page.id,
    nodeId: res.newId
  })) as { readonly metadata?: unknown; readonly code: string }
  ctx.stores.project.update((s) => ({ ...s, state: nextState, codeData }))
}
