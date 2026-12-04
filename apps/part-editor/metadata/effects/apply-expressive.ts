/**
 * Applies expressive inspector actions (responsive layout, visual states, model form / column
 * generation) to the selected node and persists via `dev-server.writePage`.
 */
import { defineEffect } from '@migaia/part-host'
import type { IProjectEffectContext } from '../.generated/project-types.d.ts'
import type { IDraftState } from '../stores/draft.ts'
import type { IProjectState } from '../stores/project.ts'
import type { IUiState } from '../stores/ui.ts'
import type { INode, IPage, IState, IWritePageResult } from '../types.ts'

/** Action payload dispatched from `studio:expressive-inspector` events. */
type IExpressiveAction = {
  readonly op?: 'responsive' | 'state' | 'generateForm' | 'mapColumns'
  readonly payload?: Readonly<Record<string, unknown>>
}

/** Recursively replaces the node matching `targetId` with `transform(node)`. */
function updateNodeById(node: INode, targetId: string, transform: (n: INode) => INode): INode {
  if (node.id === targetId) return transform(node)
  if (!node.children || node.children.length === 0) return node
  let changed = false
  const nextChildren = node.children.map((child) => {
    const updated = updateNodeById(child, targetId, transform)
    if (updated !== child) changed = true
    return updated
  })
  return changed ? { ...node, children: nextChildren } : node
}

/**
 * Table sections for model `modelId` mapped onto table `tableId`: a header row with an ID column
 * and a column named after the model. The composed table takes sections as children, so mapping
 * replaces them.
 */
function mappedColumnHeader(tableId: string, modelId: string): INode[] {
  return [
    {
      id: `${tableId}-head`,
      part: 'shadcn:table-header',
      children: [
        {
          id: `${tableId}-head-row`,
          part: 'shadcn:table-row',
          children: [
            { id: `${tableId}-head-id`, part: 'shadcn:table-head', props: { text: 'ID' } },
            { id: `${tableId}-head-name`, part: 'shadcn:table-head', props: { text: modelId } }
          ]
        }
      ]
    }
  ]
}

/** Transforms a selected node according to an expressive inspector action using schema-valid fields. */
function applyExpressiveToNode(node: INode, action: IExpressiveAction): INode {
  const rec = { ...(node as Record<string, unknown>) }
  const payload = action.payload ?? {}
  if (action.op === 'responsive' && typeof payload.breakpoint === 'string') {
    const layout = (payload.layout as Record<string, unknown> | undefined) ?? {}
    const curStyle = (rec.style as Record<string, string | number> | undefined) ?? {}
    const curData = (rec.data as Record<string, unknown> | undefined) ?? {}
    rec.style = {
      ...curStyle,
      ...(typeof layout.display === 'string' ? { display: layout.display } : {}),
      ...(typeof layout.direction === 'string' ? { flexDirection: layout.direction } : {}),
      ...(typeof layout.gap === 'string' ? { gap: layout.gap } : {})
    }
    rec.data = { ...curData, [`responsive-${payload.breakpoint}`]: JSON.stringify(layout) }
    return rec as unknown as INode
  }
  if (action.op === 'state' && typeof payload.state === 'string') {
    const cls = String(payload.className ?? '').trim()
    const curData = (rec.data as Record<string, unknown> | undefined) ?? {}
    rec.data = { ...curData, [`state-${payload.state}`]: cls }
    if (cls.length > 0) {
      const curClass = typeof rec.className === 'string' ? rec.className.trim() : ''
      const prefixed = `${payload.state}:${cls}`
      rec.className = curClass.length > 0 ? `${curClass} ${prefixed}` : prefixed
    }
    return rec as unknown as INode
  }
  if (action.op === 'generateForm' && typeof payload.modelId === 'string') {
    rec.form = { ...(rec.form as Record<string, unknown> | undefined), model: payload.modelId }
    return rec as unknown as INode
  }
  if (action.op === 'mapColumns' && typeof payload.modelId === 'string') {
    rec.children = mappedColumnHeader(String(rec.id), payload.modelId)
    return rec as unknown as INode
  }
  return node
}

export default defineEffect({
  run: 'applyExpressive',
  writes: ['draft', 'project', 'ui'],
  resources: ['dev-server'],
  input: 'studio-action',
  result: 'studio-result'
})

/** Persists an expressive inspector mutation to `draft.page` and `dev-server`. */
export async function applyExpressive(
  ctx: IProjectEffectContext<'apply-expressive'>
): Promise<void> {
  const action = ctx.detail as IExpressiveAction | undefined
  if (!action?.op) return
  const draft = ctx.stores.draft.get() as IDraftState
  const project = ctx.stores.project.get() as IProjectState
  if (!draft.page || !draft.selected) return

  const nextRoot = updateNodeById(draft.page.root, draft.selected, (n) =>
    applyExpressiveToNode(n, action)
  )
  if (nextRoot === draft.page.root) return

  const prev = draft.page
  const nextPage: IPage = { ...draft.page, root: nextRoot }
  ctx.stores.draft.update((d) => ({
    ...d,
    past: [...(d as unknown as IDraftState).past, prev],
    future: [],
    page: nextPage
  }))

  const result = (await ctx.resources['dev-server'].writePage({
    project: project.projectId,
    page: nextPage,
    immediate: true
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
  ctx.stores.project.update((s) => ({ ...s, state: nextState }))
}
