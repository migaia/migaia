/** Toggles advanced slug options in creation dialogs. */
import { defineEffect } from '@migaia/part-host'
import { writeField, type IMutableStore } from '../helpers/action-utils.ts'

type ICtx = {
  readonly detail?: {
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

/** Toggles advanced slug options in creation dialogs. */
export async function runToggleAdvanced(ctx: ICtx): Promise<void> {
  writeField(ctx.stores.ui, 'advancedSlugOpen', !ctx.stores.ui.get().advancedSlugOpen)
}

export default defineEffect({ run: 'runToggleAdvanced', reads: ['ui'], writes: ['ui'] })
