/** Expands or collapses one governance domain in the left rail. */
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

/** Expands or collapses one governance domain in the left rail. */
export async function runToggleRailDomain(ctx: ICtx): Promise<void> {
  const v = ctx.detail?.value
  if (!v) return
  writeField(
    ctx.stores.ui,
    'expandedRailDomain',
    String(ctx.stores.ui.get().expandedRailDomain ?? '') === v ? '' : v
  )
}

export default defineEffect({ run: 'runToggleRailDomain', reads: ['ui'], writes: ['ui'] })
