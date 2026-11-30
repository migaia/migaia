/** Opens the Governance asset ship/release modal for a target asset. */
import { defineEffect } from '@migaia/part-host'
import { writeField, type IMutableStore } from '../helpers/action-utils.ts'

type ICtx = {
  readonly detail?: { readonly value?: string; readonly name?: string; readonly role?: string }
  readonly stores: { readonly ui: IMutableStore }
  readonly resources?: Readonly<Record<string, unknown>>
  readonly raise?: (code: string, params?: Readonly<Record<string, unknown>>) => never
  readonly signal?: AbortSignal
}

/** Initializes ship modal state and opens it. */
export async function runGovOpenShip(ctx: ICtx): Promise<void> {
  const key = ctx.detail?.value
  if (!key) return
  writeField(ctx.stores.ui, 'govActiveAssetKey', key)
  writeField(ctx.stores.ui, 'govActiveAssetName', ctx.detail?.name ?? key)
  writeField(ctx.stores.ui, 'govActiveAssetMeta', ctx.detail?.role ?? '1.0.0')
  writeField(ctx.stores.ui, 'govShipBump', 'patch')
  writeField(ctx.stores.ui, 'govShipChannel', 'staging')
  writeField(ctx.stores.ui, 'dialogSlugError', '')
  writeField(ctx.stores.ui, 'govShipOpen', true)
}

export default defineEffect({ run: 'runGovOpenShip', writes: ['ui'] })
