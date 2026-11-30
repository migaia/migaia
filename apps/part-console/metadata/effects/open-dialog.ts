/** Opens a named modal dialog and clears prior validation errors. */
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

/** Opens a named modal dialog and clears prior validation errors. */
export async function runOpenDialog(ctx: ICtx): Promise<void> {
  const d = ctx.detail?.dialog
  if (!d) return
  writeField(ctx.stores.ui, 'menuOpen', false)
  writeField(ctx.stores.ui, 'tenantMenuOpen', false)
  writeField(ctx.stores.ui, 'dialogNameError', '')
  writeField(ctx.stores.ui, 'dialogSlugError', '')
  writeField(ctx.stores.ui, 'advancedSlugOpen', false)
  writeField(ctx.stores.ui, 'slugTouched', false)
  writeField(ctx.stores.ui, d, true)
}

export default defineEffect({ run: 'runOpenDialog', writes: ['ui'] })
