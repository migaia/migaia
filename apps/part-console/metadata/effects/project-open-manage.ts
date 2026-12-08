/** Opens the manage dialog of one project card. */
import { defineEffect } from '@migaia/part-host'
import { type IMutableStore } from '../helpers/action-utils.ts'

type ICtx = {
  readonly detail?: { readonly value?: string; readonly name?: string }
  readonly stores: { readonly ui: IMutableStore }
  readonly resources?: Readonly<Record<string, unknown>>
  readonly raise?: (code: string, params?: Readonly<Record<string, unknown>>) => never
  readonly signal?: AbortSignal
}

/** Remembers the project, forgets what an earlier dialog left, and opens it; no id does nothing. */
export async function runProjectOpenManage(ctx: ICtx): Promise<void> {
  /** Project id of the card. */
  const id = ctx.detail?.value
  if (!id) return
  ctx.stores.ui.setField('projectManageId', id)
  ctx.stores.ui.setField('projectManageTitle', ctx.detail?.name || id)
  ctx.stores.ui.setField('projectDeleteConfirm', '')
  ctx.stores.ui.setField('projectDeleteConfirmError', '')
  ctx.stores.ui.setField('projectManageError', '')
  ctx.stores.ui.setField('projectManageOpen', true)
}

export default defineEffect({ run: 'runProjectOpenManage', writes: ['ui'] })
