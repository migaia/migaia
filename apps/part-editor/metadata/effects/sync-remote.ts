/**
 * Follows edits another author (an agent through the catalog MCP) makes while the editor is open:
 * on each `studio:remote-watch` check it compares the catalog revision with the one the open page
 * was loaded at and, when they differ, reloads the state and the open page and adopts the revision
 * as the base of later page writes. The editor server syncs its workspace while answering the
 * revision, so the preview reloads too. An open layout tree is reloaded from its layout unit, and
 * the code panel is read again for the node the inspector shows.
 */
import { defineEffect } from '@migaia/part-host'
import type { IProjectEffectContext } from '../.generated/project-types.d.ts'
import { draftWriteOrder } from '../helpers/draft-write-order.ts'
import { refreshedPage } from '../helpers/layout-page.ts'
import { collectIds } from '../helpers/tree.ts'
import type { IDraftState } from '../stores/draft.ts'
import type { IProjectState } from '../stores/project.ts'
import type { IState } from '../types.ts'

export default defineEffect({
  run: 'syncRemote',
  writes: ['project', 'draft'],
  resources: ['dev-server'],
  input: 'studio-action',
  result: 'studio-void'
})

/**
 * Reloads state when the catalog revision moved. A project without a revision (local dev) is not
 * checked, and a pending human page write skips the reload so it never replaces an unsaved draft;
 * the next check picks the change up. So does a human edit made while the state was read: the
 * answer may predate its write, and adopting it would drop the edit from the draft. An edit still
 * running in the draft write order also skips it: a server edit (a node insert) bumps the revision
 * before it puts its page and selection in the draft, and a reload in between would show the new
 * node with the previous node still selected.
 */
export async function syncRemote(ctx: IProjectEffectContext<'sync-remote'>): Promise<void> {
  const project = ctx.stores.project.get() as IProjectState
  if (typeof project.state?.rev !== 'number') return
  // Compared with the revision the open page was loaded at, not the state's: another effect may
  // have reloaded the state alone, leaving the page behind.
  /** Revision the open page was loaded at. */
  const held = (
    (await ctx.resources['dev-server'].adoptedRevision({ project: project.projectId })) as {
      readonly rev?: number
    }
  ).rev
  const remote = (await ctx.resources['dev-server'].remoteRevision({
    project: project.projectId
  })) as {
    readonly rev?: number
  }
  if (typeof remote.rev !== 'number' || remote.rev === held) return
  if (draftWriteOrder.busy) return
  if (await ctx.resources['dev-server'].isWriting({ project: project.projectId })) return
  /** Open page before the read; any other page after it means the human edited meanwhile. */
  const before = (ctx.stores.draft.get() as IDraftState).page
  const next = (await ctx.resources['dev-server'].getState({
    project: project.projectId
  })) as IState
  if (draftWriteOrder.busy) return
  if (await ctx.resources['dev-server'].isWriting({ project: project.projectId })) return
  if ((ctx.stores.draft.get() as IDraftState).page !== before) return
  ctx.stores.project.update((s) => ({ ...s, state: next }))
  ctx.stores.draft.update((d) => refreshDraft(d as IDraftState, next))
  if (typeof next.rev === 'number')
    await ctx.resources['dev-server'].adoptRevision({ project: project.projectId, rev: next.rev })
  /** Open page and selection after the reload. */
  const draft = ctx.stores.draft.get() as IDraftState
  if (draft.page === undefined) return
  const codeData = (await ctx.resources['dev-server'].getNodeCode({
    project: project.projectId,
    pageId: draft.page.id,
    nodeId: draft.selected ?? draft.page.root.id
  })) as IProjectState['codeData']
  ctx.stores.project.update((s) => ({ ...s, codeData }))
}

/** Empty undo and redo history, page and message entries alike. */
const NO_HISTORY = { past: [], future: [], i18nPast: [], i18nFuture: [] } as const

/** Open page and selection after a remote reload: nodes the change removed are deselected. */
function refreshDraft(draft: IDraftState, next: IState): IDraftState {
  if (draft.page === undefined) return draft
  /** Open page as the reload reports it (a layout tree from its unit); an unsaved layout stays. */
  const page = refreshedPage(next, draft.page.id, draft.page)
  /** Ids still on the page, collected once. */
  const ids = collectIds(page.root)
  /** Selected node, kept only while it is still on the page. */
  const selected =
    draft.selected !== undefined && ids.has(draft.selected) ? draft.selected : undefined
  /** Multi-selection without the removed nodes. */
  const selectedIds = draft.selectedIds.filter((id) => ids.has(id))
  // The human's own write comes back unchanged and keeps its history. Another author's edit makes
  // the history stale: undo writes a page back whole and would erase that edit, so it is dropped.
  /** True when the reloaded page differs from the open draft. */
  const changed = JSON.stringify(page) !== JSON.stringify(draft.page)
  return { ...draft, ...(changed ? NO_HISTORY : {}), page, selected, selectedIds }
}
