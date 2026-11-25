/**
 * Loads the discovered project list and initial project state on mount via `dev-server`.
 */
import { defineEffect, type IEffectContext } from '@migaia/part-host'
import type { IDraftState } from '../stores/draft.ts'
import type { IProjectState } from '../stores/project.ts'
import type { IUiState } from '../stores/ui.ts'
import type { IProjectsResponse, IState } from '../types.ts'

export default defineEffect({
  run: 'loadStudio',
  writes: ['draft', 'project', 'ui'],
  resources: ['dev-server']
})

/** Initializes discovered projects, active project state, initial selection, and Code tab snippet. */
export async function loadStudio(ctx: IEffectContext): Promise<void> {
  /** Discovered projects list from `GET /__poc/projects`. */
  const listing = (await ctx.resources['dev-server'].listProjects()) as IProjectsResponse
  /** Active project id to open first. */
  const projectId =
    listing.defaultProject || listing.projects[0]?.id || (ctx.stores.project.get() as IProjectState).projectId
  /** Full scanned state of the opened project. */
  const state = (await ctx.resources['dev-server'].getState({ project: projectId })) as IState
  /** First page in the opened project. */
  const firstPage = state.pages[0]
  /** Root node id of the first page. */
  const rootId = firstPage?.root.id
  /** Default unit inspected in the Graph tab. */
  const firstUnit = state.graph.nodes.find((n) => n.kind === 'store') ?? state.graph.nodes.find((n) => n.kind !== 'node')

  ctx.stores.project.update((s: IProjectState) => ({
    ...s,
    projectId,
    projects: state.projects ?? listing.projects,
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
  if (firstUnit) {
    ctx.stores.ui.update((u: IUiState) => ({ ...u, queryKind: firstUnit.kind, queryId: firstUnit.id }))
  }
  if (firstPage && rootId) {
    const codeData = (await ctx.resources['dev-server'].getNodeCode({
      project: projectId,
      pageId: firstPage.id,
      nodeId: rootId
    })) as { readonly metadata?: unknown; readonly code: string }
    ctx.stores.project.update((s: IProjectState) => ({ ...s, codeData }))
  }
}
