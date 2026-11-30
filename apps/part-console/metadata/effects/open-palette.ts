/** Opens the global command palette with an empty query. */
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

/** Opens the global command palette with an empty query. */
export async function runOpenPalette(ctx: ICtx): Promise<void> {
  writeField(ctx.stores.ui, 'paletteQuery', '')
  writeField(ctx.stores.ui, 'paletteOpen', true)
}

export default defineEffect({ run: 'runOpenPalette', writes: ['ui'] })
