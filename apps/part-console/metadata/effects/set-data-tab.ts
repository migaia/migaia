/** Switches the Data page sub-tab (`resources` | `models`) and updates URL query. */
import { defineEffect } from '@migaia/part-host'
import { writeField, type IMutableStore } from '../helpers/action-utils.ts'
import { navigateTo } from '../helpers/nav.ts'

type ICtx = {
  readonly detail?: { readonly value?: string }
  readonly stores: { readonly ui: IMutableStore }
  readonly resources?: Readonly<Record<string, unknown>>
  readonly raise?: (code: string, params?: Readonly<Record<string, unknown>>) => never
  readonly signal?: AbortSignal
}

/** Updates `ui.dataTab` and syncs `?tab=` query string. */
export async function runSetDataTab(ctx: ICtx): Promise<void> {
  const next = ctx.detail?.value === 'models' ? 'models' : 'resources'
  writeField(ctx.stores.ui, 'dataTab', next)
  if (typeof globalThis.location === 'object')
    navigateTo(`${globalThis.location.pathname}?tab=${next}`)
}

export default defineEffect({ run: 'runSetDataTab', writes: ['ui'] })
