/** Opens the delete dialog of one workspace row. */
import { defineEffect } from '@migaia/part-host'
import { type IMutableStore } from '../helpers/action-utils.ts'

type ICtx = {
  readonly detail?: { readonly value?: string }
  readonly stores: { readonly ui: IMutableStore }
  readonly resources?: Readonly<Record<string, unknown>>
  readonly raise?: (code: string, params?: Readonly<Record<string, unknown>>) => never
  readonly signal?: AbortSignal
}

/** Remembers the workspace, forgets what an earlier dialog left, and opens it. */
export async function runOpenWorkspaceDelete(ctx: ICtx): Promise<void> {
  /** Workspace id of the row. */
  const id = ctx.detail?.value
  if (!id) return
  ctx.stores.ui.setField('workspaceDeleteId', id)
  ctx.stores.ui.setField('workspaceDeleteConfirm', '')
  ctx.stores.ui.setField('workspaceDeleteConfirmError', '')
  ctx.stores.ui.setField('workspaceDeleteError', '')
  ctx.stores.ui.setField('workspaceDeleteOpen', true)
}

export default defineEffect({ run: 'runOpenWorkspaceDelete', writes: ['ui'] })
