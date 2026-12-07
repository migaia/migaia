/**
 * Shows what the hosted project's agent does: on each `studio:remote-watch` check it reads the
 * agent's MCP calls after the editor's cursor from the catalog feed and shows each on the graph
 * (trail, pulse, recent activity). Local dev receives the same calls over Vite HMR instead, so a
 * project without a catalog revision is not asked.
 */
import { defineEffect } from '@migaia/part-host'
import type { IProjectEffectContext } from '../.generated/project-types.d.ts'
import { showAgentCall, type IAgentCall } from '../helpers/agent-activity.ts'
import type { IProjectState } from '../stores/project.ts'
import type { IUiState } from '../stores/ui.ts'

export default defineEffect({
  run: 'pullAgentActivity',
  reads: ['project'],
  writes: ['ui'],
  resources: ['dev-server'],
  input: 'studio-action',
  result: 'studio-void'
})

/** Feed answer: calls after the asked cursor, and the cursor to ask from next. */
type IFeedPage = { readonly cursor?: number; readonly items?: readonly IAgentCall[] }

/** Reads the calls after `ui.agentCursor` and shows them oldest first. */
export async function pullAgentActivity(
  ctx: IProjectEffectContext<'pull-agent-activity'>
): Promise<void> {
  const project = ctx.stores.project.get() as IProjectState
  if (typeof project.state?.rev !== 'number') return
  const ui = ctx.stores.ui.get() as IUiState
  const page = (await ctx.resources['dev-server'].agentActivity({
    project: project.projectId,
    after: ui.agentCursor ?? 0
  })) as IFeedPage
  if (typeof page.cursor !== 'number') return
  /** Cursor the feed answered with. */
  const cursor = page.cursor
  /** First read since the editor opened: its calls are history, listed but not pulsed. */
  const first = ui.agentCursor === undefined
  ctx.stores.ui.update((u) => showCalls(u as IUiState, page.items ?? [], cursor, first) as typeof u)
}

/**
 * `ui` after showing `calls` in order and moving the cursor to `cursor`; `history` calls (the first
 * read) leave no pulse, since they happened before the editor opened.
 */
function showCalls(
  ui: IUiState,
  calls: readonly IAgentCall[],
  cursor: number,
  history: boolean
): IUiState {
  /** UI state as each call is shown. */
  let next = ui
  for (const call of calls) next = showAgentCall(next, call)
  return { ...next, agentCursor: cursor, ...(history ? { agentPulse: [] } : {}) }
}
