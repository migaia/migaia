/** Opens the Governance asset ship/release modal for a target asset. */
import { defineEffect } from '@migaia/part-host'
import { type IMutableStore } from '../helpers/action-utils.ts'

type ICtx = {
  /** The list row: key, name, version text and the scope that defines it. */
  readonly detail?: {
    readonly value?: string
    readonly name?: string
    readonly role?: string
    readonly scope?: string
  }
  readonly stores: { readonly ui: IMutableStore }
  readonly resources?: Readonly<Record<string, unknown>>
  readonly raise?: (code: string, params?: Readonly<Record<string, unknown>>) => never
  readonly signal?: AbortSignal
}

/** Initializes ship modal state and opens it. */
export async function runGovOpenShip(ctx: ICtx): Promise<void> {
  const key = ctx.detail?.value
  if (!key) return
  ctx.stores.ui.setField('govActiveAssetKey', key)
  ctx.stores.ui.setField('govActiveAssetName', ctx.detail?.name ?? key)
  ctx.stores.ui.setField('govActiveAssetMeta', ctx.detail?.role ?? '')
  ctx.stores.ui.setField('govActiveAssetScope', ctx.detail?.scope ?? 'org')
  ctx.stores.ui.setField('govShipBump', 'patch')
  ctx.stores.ui.setField('govShipChannel', 'staging')
  ctx.stores.ui.setField('dialogSlugError', '')
  ctx.stores.ui.setField('govShipOpen', true)
}

export default defineEffect({ run: 'runGovOpenShip', writes: ['ui'] })
