/**
 * Runs the data section builders on the selected node through the host's edit commands, as one undo
 * step each: columns from the bound source (`columns-from-source`), a form from a model
 * (`generate-form`, which then selects the new form), and the empty state of a list template (a
 * text node after the list, shown while the source is empty, its text a new message).
 */
import { defineEffect } from '@migaia/part-host'
import type { IProjectEffectContext } from '../.generated/project-types.d.ts'
import { appendHistoryStep } from '../helpers/e4-ops.ts'
import { landedPage } from '../helpers/landed-page.ts'
import { refreshedPage } from '../helpers/layout-page.ts'
import { draftWriteOrder } from '../helpers/draft-write-order.ts'
import { savePendingPage, writeLandedPage } from '../helpers/pending-page.ts'
import { UNSET } from '../helpers/selection-rows.ts'
import { freshId } from '../helpers/tree.ts'
import { studioMessages } from '../messages/studio.ts'
import type { IEditCommandHttpResult } from '../resources/dev-server.ts'
import type { IDraftState } from '../stores/draft.ts'
import type { IProjectState } from '../stores/project.ts'
import type { IUiState } from '../stores/ui.ts'
import type { IPage, IState } from '../types.ts'

/** Builder action sent by the data section. */
type IDataAction =
  | { readonly op: 'columns' }
  | { readonly op: 'form'; readonly model: string; readonly submitEffect: string }
  | { readonly op: 'empty'; readonly when: unknown }

/** One edit command request. */
type IEditRequest = {
  readonly command: string
  readonly payload: Readonly<Record<string, unknown>>
}

/** Part of the empty-state node a list template gets. */
const EMPTY_TEXT_PART = 'shadcn:text'

export default defineEffect({
  run: 'dataGenerate',
  writes: ['draft', 'project', 'ui'],
  resources: ['dev-server'],
  input: 'studio-action',
  result: 'studio-void'
})

/** Edit commands of `action` on node `nodeId` of `page`, in order. */
function requestsOf(page: IPage, nodeId: string, action: IDataAction): IEditRequest[] {
  if (action.op === 'columns')
    return [{ command: 'columns-from-source', payload: { page: page.id, nodeId } }]
  if (action.op === 'form')
    return [
      {
        command: 'generate-form',
        payload: {
          page: page.id,
          parentId: nodeId,
          model: action.model,
          ...(action.submitEffect === UNSET || action.submitEffect === ''
            ? {}
            : { submitEffect: action.submitEffect })
        }
      }
    ]
  /** Id of the empty-state node. */
  const id = freshId(page.root, 'empty-text')
  return [
    {
      command: 'add-node',
      payload: {
        page: page.id,
        afterNodeId: nodeId,
        node: { id, part: EMPTY_TEXT_PART, when: action.when }
      }
    },
    {
      command: 'set-i18n-text',
      payload: {
        page: page.id,
        nodeId: id,
        target: { kind: 'prop', name: 'text' },
        values: { zh: studioMessages.zh.templateEmptyText, en: studioMessages.en.templateEmptyText }
      }
    }
  ]
}

/** Records the write status of the builder in the UI. */
function writeStatus(
  ctx: IProjectEffectContext<'data-generate'>,
  ok: boolean | undefined,
  error?: string
) {
  ctx.stores.ui.update((u) => ({
    ...u,
    ...(ok === undefined ? { pendingWriteAt: performance.now() } : {}),
    writeStatus: {
      phase: ok === undefined ? 'writing' : ok ? 'saved' : 'error',
      error,
      lastWriteMs: (u as unknown as IUiState).writeStatus.lastWriteMs,
      paintMs: (u as unknown as IUiState).writeStatus.paintMs
    }
  }))
}

/**
 * Runs one builder action, then records one history step and refreshes the page. It runs in the
 * draft write order: it reads the page back from the server and may select the form it made, and a
 * remote reload waits until both are in the draft.
 */
export function dataGenerate(ctx: IProjectEffectContext<'data-generate'>): Promise<void> {
  return draftWriteOrder.run(() => dataGenerateNow(ctx))
}

/** Runs the builder action once the writes queued before it ran. */
async function dataGenerateNow(ctx: IProjectEffectContext<'data-generate'>): Promise<void> {
  /** Action sent by the data section. */
  const action = ctx.detail as IDataAction | undefined
  /** Draft before the action. */
  const draft = ctx.stores.draft.get() as IDraftState
  /** Active project. */
  const project = ctx.stores.project.get() as IProjectState
  if (action === undefined || draft.page === undefined || draft.selected === undefined) return
  /** Page before the action, kept for undo. */
  const prevPage = draft.page
  writeStatus(ctx, undefined)
  /** Result of the last command run. */
  let res: IEditCommandHttpResult = { ok: true }
  await savePendingPage(ctx.resources['dev-server'], project.projectId, prevPage)
  for (const request of requestsOf(prevPage, draft.selected, action)) {
    res = (await ctx.resources['dev-server'].runEditCommand({
      project: project.projectId,
      ...request
    })) as IEditCommandHttpResult
    if (!res.ok) break
  }
  writeStatus(ctx, res.ok, res.error)
  if (!res.ok) return
  /** Project state after the write. */
  const nextState = (await ctx.resources['dev-server'].getState({
    project: project.projectId
  })) as IState
  /** Page the command stored. */
  const stored = refreshedPage(nextState, prevPage.id, prevPage)
  /** Stored page with the draft edits made while the command ran. */
  const landed = landedPage(prevPage, (ctx.stores.draft.get() as IDraftState).page, stored)
  ctx.stores.draft.update((d) => ({
    ...d,
    ...appendHistoryStep(d as unknown as IDraftState, prevPage, null),
    page: landed,
    ...(action.op === 'form' && res.id !== undefined ? { selected: res.id } : {})
  }))
  ctx.stores.project.update((s) => ({ ...s, state: nextState }))
  await writeLandedPage(ctx.resources['dev-server'], project.projectId, landed, stored)
  if (action.op === 'form') ctx.stores.ui.update((u) => ({ ...u, formSkipped: res.skipped ?? [] }))
}
