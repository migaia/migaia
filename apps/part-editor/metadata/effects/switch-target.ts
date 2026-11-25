/**
 * Switches the opened project (`acme/orders-app`, `platform/studio`, etc.) via `dev-server`.
 */
import { defineEffect, type IEffectContext } from '@migaia/part-host'
import type { IDraftState } from '../stores/draft.ts'
import type { IProjectState } from '../stores/project.ts'
import type { IUiState } from '../stores/ui.ts'
import type { IState } from '../types.ts'

export default defineEffect({
  run: 'switchTarget',
  writes: ['draft', 'project', 'ui'],
  resources: ['dev-server']
})

/** Opens the selected project id, reloads its state/pages, and resets preview frame + history. */
export async function switchTarget(ctx: IEffectContext): Promise<void> {
  /** Requested `<org>/<name>` project id from the open-project selector. */
  const nextProject = typeof ctx.detail === 'string' && ctx.detail.length > 0 ? ctx.detail : 'acme/orders-app'
  ctx.stores.project.update((s: IProjectState) => ({ ...s, projectId: nextProject, storeMsg: '' }))
  /** Scanned state for the newly opened project. */
  const state = (await ctx.resources['dev-server'].getState({ project: nextProject })) as IState
  /** First page in the newly opened project. */
  const firstPage = state.pages[0]
  /** Root node id of the first page. */
  const rootId = firstPage?.root.id
  /** Default unit inspected in the Graph tab. */
  const firstUnit = state.graph.nodes.find((n) => n.kind === 'store') ?? state.graph.nodes.find((n) => n.kind !== 'node')

  ctx.stores.project.update((s: IProjectState) => ({
    ...s,
    projectId: nextProject,
    projects: state.projects ?? s.projects,
    state
  }))
  ctx.stores.draft.update((d: IDraftState) => ({
    ...d,
    page: firstPage,
    past: [],
    future: [],
    selected: rootId,
    hovered: undefined
  }))
  ctx.stores.ui.update((u: IUiState) => ({
    ...u,
    frameKey: u.frameKey + 1,
    writeStatus: { phase: 'idle' },
    pendingWriteAt: undefined,
    ...(firstUnit ? { queryKind: firstUnit.kind, queryId: firstUnit.id } : {})
  }))
  if (firstPage && rootId) {
    const codeData = (await ctx.resources['dev-server'].getNodeCode({
      project: nextProject,
      pageId: firstPage.id,
      nodeId: rootId
    })) as { readonly metadata?: unknown; readonly code: string }
    ctx.stores.project.update((s: IProjectState) => ({ ...s, codeData }))
  }
}
