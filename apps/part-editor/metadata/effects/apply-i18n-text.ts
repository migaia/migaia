/**
 * Applies an inline bilingual zh/en text or `aria-label` edit atomically through `POST
 * /__part/edit` (`set-i18n-text`), updating the project's messages catalog and binding `{ $t }` on
 * the node as 1 undoable step with zero full-page preview reload.
 */
import { defineEffect } from '@migaia/part-host'
import type { IProjectEffectContext } from '../.generated/project-types.d.ts'
import { applyNodePatch } from '../helpers/draft-ops.ts'
import { draftWriteOrder } from '../helpers/draft-write-order.ts'
import { appendHistoryStep } from '../helpers/e4-ops.ts'
import { isUnsavedLayoutPage, refreshedPage } from '../helpers/layout-page.ts'
import { pageWithStepText } from '../helpers/step-text.ts'
import type { IEditCommandHttpResult } from '../resources/dev-server.ts'
import type { IDraftState, II18nUndoMeta } from '../stores/draft.ts'
import type { IProjectState } from '../stores/project.ts'
import type { IUiState } from '../stores/ui.ts'
import type { IPage, IState } from '../types.ts'

/**
 * Bilingual text edit: a prop or `aria-*` text of a node (the accessibility section, a prop row) or
 * a text argument of an event-chain step (`kind: 'step'`, with its event and the path from the
 * chain to the step, such as `['steps', 0, 'then', 1]`).
 */
export type II18nTextDetail = {
  readonly kind: 'prop' | 'aria' | 'step'
  readonly name: string
  readonly key?: string
  readonly event?: string
  readonly path?: readonly (string | number)[]
  readonly zh: string
  readonly en: string
}

/** `set-i18n-text` target of a node text edit. */
export type II18nEditTarget = Pick<II18nTextDetail, 'kind' | 'name' | 'event' | 'path'>

/** Shared context shape required to execute `set-i18n-text` and refresh project state. */
type II18nExecContext = Pick<IProjectEffectContext<'apply-i18n-text'>, 'stores' | 'resources'>

export default defineEffect({
  run: 'applyI18nText',
  writes: ['draft', 'project', 'ui'],
  resources: ['dev-server'],
  input: 'studio-action',
  result: 'studio-result'
})

/**
 * `set-i18n-text` target of `detail`: the prop or aria name, or a step text with its event and
 * path.
 */
function editTarget(detail: II18nTextDetail): II18nEditTarget {
  return detail.kind === 'step'
    ? { kind: 'step', name: detail.name, event: detail.event, path: detail.path }
    : { kind: detail.kind, name: detail.name }
}

/**
 * Stores a text edited on an unsaved layout in the draft. The layout file does not exist yet, so
 * the text has no catalog to go to: a prop or aria text stays a literal `{ zh, en }` pair, which
 * saving the layout moves to the catalog; a step text becomes a plain string (see
 * `pageWithStepText`).
 */
function keepLiteralText(
  ctx: II18nExecContext,
  page: IPage,
  nodeId: string,
  detail: II18nTextDetail
): void {
  /** Page with the literal text on the node. */
  const next =
    detail.kind === 'step'
      ? pageWithStepText(
          page,
          nodeId,
          detail,
          (ctx.stores.ui.get() as unknown as IUiState).locale === 'zh' ? 'zh' : 'en'
        )
      : applyNodePatch(page, nodeId, {
          op: detail.kind === 'aria' ? 'aria' : 'prop',
          name: detail.name,
          value: { zh: detail.zh, en: detail.en }
        })
  if (next === undefined) return
  ctx.stores.draft.update((d) => ({
    ...d,
    ...appendHistoryStep(d as unknown as IDraftState, page, null),
    page: next
  }))
}

/**
 * Executes `set-i18n-text` through `POST /__part/edit`, records undo metadata, and refreshes state.
 * Runs in the draft write order, after the writes queued before it.
 */
export function executeI18nTextCommit(
  ctx: II18nExecContext,
  detail: II18nTextDetail
): Promise<void> {
  return draftWriteOrder.run(() => commitI18nText(ctx, detail))
}

/** Sends one text edit and reads the edited page back into the draft. */
async function commitI18nText(ctx: II18nExecContext, detail: II18nTextDetail): Promise<void> {
  const draft = ctx.stores.draft.get() as IDraftState
  const project = ctx.stores.project.get() as IProjectState
  if (!draft.page || !draft.selected) return

  const prevPage = draft.page
  const pageId = draft.page.id
  const nodeId = draft.selected
  if (isUnsavedLayoutPage(prevPage)) {
    keepLiteralText(ctx, prevPage, nodeId, detail)
    return
  }
  ctx.stores.ui.update((u) => ({
    ...u,
    pendingWriteAt: performance.now(),
    writeStatus: {
      phase: 'writing',
      lastWriteMs: (u as unknown as IUiState).writeStatus.lastWriteMs,
      paintMs: undefined
    }
  }))

  const values: Record<string, string> = { zh: detail.zh, en: detail.en }
  /** Edit target as the stored page addresses it. */
  const target = editTarget(detail)
  const res = (await ctx.resources['dev-server'].runEditCommand({
    project: project.projectId,
    command: 'set-i18n-text',
    payload: {
      page: pageId,
      nodeId,
      target,
      ...(detail.key ? { key: detail.key } : {}),
      values
    }
  })) as IEditCommandHttpResult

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
  /** Page as the server holds it after the edit (a layout tree is read from its layout unit). */
  const storedPage = refreshedPage(nextState, pageId, prevPage)
  const undoMeta: II18nUndoMeta | null = res.messageKey
    ? {
        pageId,
        nodeId,
        target,
        key: res.messageKey,
        unitId: res.messageUnitId,
        previousValues: res.previousValues ?? {},
        nextValues: values,
        previousTarget: res.previousTarget
      }
    : null

  ctx.stores.draft.update((d) => ({
    ...d,
    ...appendHistoryStep(d as unknown as IDraftState, prevPage, undoMeta),
    page: storedPage
  }))

  const codeData = (await ctx.resources['dev-server'].getNodeCode({
    project: project.projectId,
    pageId,
    nodeId
  })) as { readonly metadata?: unknown; readonly code: string }
  ctx.stores.project.update((s) => ({ ...s, state: nextState, codeData }))
}

/** Effect entry point for a bilingual text commit event carrying an `II18nTextDetail`. */
export async function applyI18nText(ctx: IProjectEffectContext<'apply-i18n-text'>): Promise<void> {
  const detail = ctx.detail as II18nTextDetail | undefined
  if (!detail?.kind || !detail?.name) return
  await executeI18nTextCommit(ctx, detail)
}
