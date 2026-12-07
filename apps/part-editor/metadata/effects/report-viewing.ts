/**
 * Tells the agent what the person has open: on each `studio:remote-watch` check it sends the open
 * page and the selected node addresses when they changed since the last report the server kept, so
 * the agent's `graph_focus` can answer "what is the person looking at" without being pointed.
 */
import { defineEffect } from '@migaia/part-host'
import type { IProjectEffectContext } from '../.generated/project-types.d.ts'
import type { IDraftState } from '../stores/draft.ts'
import type { IProjectState } from '../stores/project.ts'
import type { IUiState } from '../stores/ui.ts'

export default defineEffect({
  run: 'reportViewing',
  reads: ['project', 'draft'],
  writes: ['ui'],
  resources: ['dev-server'],
  input: 'studio-action',
  result: 'studio-void'
})

/** Sends the open page and selection when they changed; a refused report is sent again next check. */
export async function reportViewing(ctx: IProjectEffectContext<'report-viewing'>): Promise<void> {
  const project = ctx.stores.project.get() as IProjectState
  const draft = ctx.stores.draft.get() as IDraftState
  /** Open page id; empty while none is open. */
  const pageId = draft.page?.id ?? ''
  /** Selected node addresses on the open page. */
  const selected = selectedAddresses(draft, pageId)
  /** Report key compared with the last report the server kept. */
  const key = JSON.stringify([pageId, selected])
  if ((ctx.stores.ui.get() as IUiState).viewingSent === key) return
  const answer = (await ctx.resources['dev-server'].reportViewing({
    project: project.projectId,
    pageId,
    selected
  })) as { readonly ok?: boolean }
  if (answer.ok === true) ctx.stores.ui.update((u) => ({ ...u, viewingSent: key }))
}

/** Addresses of the nodes selected on page `pageId`: the batch in multi-select, else the one node. */
function selectedAddresses(draft: IDraftState, pageId: string): string[] {
  /** Selected node ids. */
  const ids = draft.multiSelectMode
    ? draft.selectedIds
    : draft.selected === undefined
      ? []
      : [draft.selected]
  return pageId === '' ? [] : ids.map((id) => `node:${pageId}/${id}`)
}
