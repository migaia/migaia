/** Closes the global command palette. */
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

/** Closes the global command palette. */
export async function runClosePalette(ctx: ICtx): Promise<void> {
  writeField(ctx.stores.ui, 'paletteOpen', false)
}

export default defineEffect({ run: 'runClosePalette', writes: ['ui'] })
