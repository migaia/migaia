/**
 * Applies an interaction-state style or prop override from the inspector states editor to
 * `node.states` through `POST /__part/edit` (`set-layer`) as 1 undoable step.
 */
import { defineEffect, type INodeStateSpec, type NodeStateName } from '@migaia/part-host'
import type { IProjectEffectContext } from '../.generated/project-types.d.ts'
import { appendHistoryStep, updateNodeById } from '../helpers/e4-ops.ts'
import { savePendingPage } from '../helpers/pending-page.ts'
import { locate } from '../helpers/tree.ts'
import type { IDraftState } from '../stores/draft.ts'
import type { IProjectState } from '../stores/project.ts'
import type { IUiState } from '../stores/ui.ts'
import type { INode, IPage, IState } from '../types.ts'

/**
 * Change of one interaction state: `tokens` are style tokens to set (null clears one), `props` are
 * prop overrides.
 */
export type IStateEditDetail = {
  readonly state: NodeStateName
  readonly tokens?: Readonly<Record<string, string | null>>
  readonly props?: Readonly<Record<string, unknown>>
}

export default defineEffect({
  run: 'applyState',
  writes: ['draft', 'project', 'ui'],
  resources: ['dev-server'],
  input: 'studio-action',
  result: 'studio-result'
})

/** Merges a per-state style/prop patch into `existing` while pruning empty state specs. */
function mergeNodeStates(
  existing: Partial<Readonly<Record<NodeStateName, INodeStateSpec>>> | undefined,
  detail: IStateEditDetail
): Partial<Readonly<Record<NodeStateName, INodeStateSpec>>> | undefined {
  const prevSpec = existing?.[detail.state] ?? {}
  const nextStyle: Record<string, string> = { ...prevSpec.style }
  if (detail.tokens) {
    for (const [key, val] of Object.entries(detail.tokens)) {
      if (val === null || val.trim() === '') delete nextStyle[key]
      else nextStyle[key] = val
    }
  }
  const nextProps: Record<string, unknown> = { ...prevSpec.props }
  if (detail.props) {
    for (const [key, val] of Object.entries(detail.props)) {
      if (val === undefined || val === false) delete nextProps[key]
      else nextProps[key] = val
    }
  }
  const nextSpec: INodeStateSpec = {
    ...(prevSpec.className ? { className: prevSpec.className } : {}),
    ...(Object.keys(nextStyle).length > 0 ? { style: nextStyle } : {}),
    ...(Object.keys(nextProps).length > 0 ? { props: nextProps } : {})
  }
  const nextStates: Partial<Record<NodeStateName, INodeStateSpec>> = { ...existing }
  if (Object.keys(nextSpec).length === 0) delete nextStates[detail.state]
  else nextStates[detail.state] = nextSpec
  return Object.keys(nextStates).length > 0 ? nextStates : undefined
}

/** Persists a `node.states` layer edit via `POST /__part/edit` (`set-layer`). */
export async function applyState(ctx: IProjectEffectContext<'apply-state'>): Promise<void> {
  const detail = ctx.detail as IStateEditDetail | undefined
  if (!detail?.state) return
  const draft = ctx.stores.draft.get() as IDraftState
  const project = ctx.stores.project.get() as IProjectState
  if (!draft.page || !draft.selected) return

  const hit = locate(draft.page.root, draft.selected)
  if (!hit) return
  const nextStates = mergeNodeStates(hit.node.states, detail)
  const nextRoot = updateNodeById(draft.page.root, draft.selected, (n) => {
    const copy: INode = { ...n }
    if (nextStates) copy.states = nextStates
    else delete copy.states
    return copy
  })

  const prev = draft.page
  const selectedId = draft.selected
  const nextPage: IPage = { ...draft.page, root: nextRoot }
  ctx.stores.draft.update((d) => ({
    ...d,
    ...appendHistoryStep(d as unknown as IDraftState, prev, null),
    page: nextPage
  }))
  ctx.stores.ui.update((u) => ({
    ...u,
    pendingWriteAt: performance.now(),
    writeStatus: {
      phase: 'writing',
      lastWriteMs: (u as unknown as IUiState).writeStatus.lastWriteMs,
      paintMs: undefined
    }
  }))

  await savePendingPage(ctx.resources['dev-server'], project.projectId, prev)
  const res = (await ctx.resources['dev-server'].runEditCommand({
    project: project.projectId,
    command: 'set-layer',
    payload: {
      page: draft.page.id,
      nodeId: selectedId,
      layer: 'states',
      value: nextStates ?? null
    }
  })) as { readonly ok: boolean; readonly error?: string }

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

  const nextState = (await ctx.resources['dev-server'].getState({
    project: project.projectId
  })) as IState
  const codeData = (await ctx.resources['dev-server'].getNodeCode({
    project: project.projectId,
    pageId: nextPage.id,
    nodeId: selectedId
  })) as { readonly metadata?: unknown; readonly code: string }
  ctx.stores.project.update((s) => ({ ...s, state: nextState, codeData }))
}
