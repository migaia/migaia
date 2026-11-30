/** Navigates to the read-only Demo tenant from the authenticated tenant list. */
import { defineEffect } from '@migaia/part-host'
import type { IMutableStore } from '../helpers/action-utils.ts'
import { navigateTo } from '../helpers/nav.ts'

type ICtx = {
  readonly stores: { readonly catalog: IMutableStore }
  readonly detail?: Readonly<Record<string, unknown>>
  readonly resources?: Readonly<Record<string, unknown>>
  readonly raise?: (code: string, params?: Readonly<Record<string, unknown>>) => never
  readonly signal?: AbortSignal
}

/** Resolves the Demo tenant id from `catalog.me` and navigates to it. */
export async function runNavigateDemo(ctx: ICtx): Promise<void> {
  const rawMe = ctx.stores.catalog.get().me as
    | {
        readonly output?: { readonly tenants?: readonly Record<string, unknown>[] }
        readonly tenants?: readonly Record<string, unknown>[]
      }
    | undefined
  const tenants = rawMe?.output?.tenants ?? rawMe?.tenants ?? []
  const demoTenant = tenants.find((t) => t.name === 'Demo' || t.id === 'demo')
  const demoId = typeof demoTenant?.id === 'string' && demoTenant.id !== '' ? demoTenant.id : 'demo'
  navigateTo(`/t/${encodeURIComponent(demoId)}`)
}

export default defineEffect({ run: 'runNavigateDemo', reads: ['catalog'] })
