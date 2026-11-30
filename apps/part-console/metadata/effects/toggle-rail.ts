/** Toggles the left navigation rail collapsed state. */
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

/** Toggles the left navigation rail collapsed state. */
export async function runToggleRail(ctx: ICtx): Promise<void> {
  writeField(ctx.stores.ui, 'railCollapsed', !ctx.stores.ui.get().railCollapsed)
}

export default defineEffect({ run: 'runToggleRail', reads: ['ui'], writes: ['ui'] })
