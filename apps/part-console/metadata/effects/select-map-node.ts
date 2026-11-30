/** Selects a node id in the 3D metadata graph inspector. */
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

/** Selects a node id in the 3D metadata graph inspector. */
export async function runSelectMapNode(ctx: ICtx): Promise<void> {
  writeField(ctx.stores.ui, 'selectedNodeId', String(ctx.detail?.value ?? ''))
}

export default defineEffect({ run: 'runSelectMapNode', writes: ['ui'] })
