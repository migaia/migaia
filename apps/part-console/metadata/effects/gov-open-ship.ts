/** Opens the Governance asset ship/release modal for a target asset. */
import { defineEffect } from '@migaia/part-host'
import { type IMutableStore } from '../helpers/action-utils.ts'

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
  ctx.stores.ui.setField( 'govActiveAssetKey', key)
  ctx.stores.ui.setField( 'govActiveAssetName', ctx.detail?.name ?? key)
  ctx.stores.ui.setField( 'govActiveAssetMeta', ctx.detail?.role ?? '1.0.0')
  ctx.stores.ui.setField( 'govShipBump', 'patch')
  ctx.stores.ui.setField( 'govShipChannel', 'staging')
  ctx.stores.ui.setField( 'dialogSlugError', '')
  ctx.stores.ui.setField( 'govShipOpen', true)
}

export default defineEffect({ run: 'runGovOpenShip', writes: ['ui'] })
