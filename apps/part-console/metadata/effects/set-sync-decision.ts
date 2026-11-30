/** Records a per-file `accept` or `skip` decision in the 3-way governance sync conflict dialog. */
import { defineEffect } from '@migaia/part-host'
import { writeField, type IMutableStore } from '../helpers/action-utils.ts'

type ICtx = {
  readonly detail?: { readonly path?: string; readonly decision?: 'accept' | 'skip' }
  readonly stores: { readonly ui: IMutableStore }
  readonly resources?: Readonly<Record<string, unknown>>
  readonly raise?: (code: string, params?: Readonly<Record<string, unknown>>) => never
  readonly signal?: AbortSignal
}

/** Updates `ui.syncDecisions[path]` to `'accept'` or `'skip'`. */
export async function runSetSyncDecision(ctx: ICtx): Promise<void> {
  const filePath = String(ctx.detail?.path ?? '')
  const decision = ctx.detail?.decision === 'accept' ? 'accept' : 'skip'
  if (filePath === '') return
  const prev =
    (ctx.stores.ui.get().syncDecisions as Record<string, 'accept' | 'skip'> | undefined) ?? {}
  writeField(ctx.stores.ui, 'syncDecisions', { ...prev, [filePath]: decision })
}

export default defineEffect({ run: 'runSetSyncDecision', reads: ['ui'], writes: ['ui'] })
