/** Dismisses the active status toast. */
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
  readonly stores: { readonly session: IMutableStore; readonly ui: IMutableStore }
  readonly resources?: Readonly<Record<string, unknown>>
  readonly raise?: (code: string, params?: Readonly<Record<string, unknown>>) => never
  readonly signal?: AbortSignal
}

/** Dismisses the active status toast. */
export async function runDismissToast(ctx: ICtx): Promise<void> {
  writeField(
    ctx.stores.ui,
    'dismissedToast',
    ctx.detail?.value ?? String(ctx.stores.session.get().statusMessage ?? '')
  )
}

export default defineEffect({ run: 'runDismissToast', reads: ['session'], writes: ['ui'] })
