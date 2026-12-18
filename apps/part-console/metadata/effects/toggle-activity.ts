/** Folds or unfolds the recent-activity rail of the organization overview. */
import { defineEffect } from '@migaia/part-host'
import { type IMutableStore } from '../helpers/action-utils.ts'

type ICtx = {
  readonly detail?: unknown
  readonly stores: { readonly ui: IMutableStore }
  readonly resources?: Readonly<Record<string, unknown>>
  readonly raise?: (code: string, params?: Readonly<Record<string, unknown>>) => never
  readonly signal?: AbortSignal
}

/** Flips whether the rail shows only its nodes. */
export async function runToggleActivity(ctx: ICtx): Promise<void> {
  ctx.stores.ui.setField('activityCollapsed', !ctx.stores.ui.get().activityCollapsed)
}

export default defineEffect({ run: 'runToggleActivity', reads: ['ui'], writes: ['ui'] })
