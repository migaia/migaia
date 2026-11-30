/** Toggles advanced slug options in creation dialogs. */
import { defineEffect } from '@migaia/part-host'
import { type IMutableStore } from '../helpers/action-utils.ts'

type ICtx = {
  readonly detail?: {
    readonly field?: string
    readonly value?: string
    readonly name?: string
    readonly role?: string
    readonly dialog?: string
    readonly depth?: number
  }
  readonly stores: { readonly ui: IMutableStore }
  readonly resources?: Readonly<Record<string, unknown>>
  readonly raise?: (code: string, params?: Readonly<Record<string, unknown>>) => never
  readonly signal?: AbortSignal
}

/** Toggles an advanced disclosure boolean in `ui` (defaults to `advancedSlugOpen`). */
export async function runToggleAdvanced(ctx: ICtx): Promise<void> {
  const key = ctx.detail?.field || 'advancedSlugOpen'
  ctx.stores.ui.setField(key, !ctx.stores.ui.get()[key])
}

export default defineEffect({ run: 'runToggleAdvanced', reads: ['ui'], writes: ['ui'] })
