/** Sets the local neighborhood depth on the 3D metadata graph. */
import { defineEffect } from '@migaia/part-host'
import { type IMutableStore } from '../helpers/action-utils.ts'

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

/** Sets the local neighborhood depth on the 3D metadata graph. */
export async function runSetLocalDepth(ctx: ICtx): Promise<void> {
  ctx.stores.ui.setField( 'localGraphDepth', Number(ctx.detail?.depth ?? 0))
}

export default defineEffect({ run: 'runSetLocalDepth', writes: ['ui'] })
