/** Updates `forms.newWorkspaceTitle` and auto-derives `forms.newWorkspaceId` until manually edited. */
import { defineEffect } from '@migaia/part-host'
import { type IMutableStore } from '../helpers/action-utils.ts'
import { deriveSlugFromTitle } from '../helpers/nav.ts'

type ICtx = {
  readonly detail?: { readonly value?: string }
  readonly stores: { readonly ui: IMutableStore; readonly forms: IMutableStore }
  readonly resources?: Readonly<Record<string, unknown>>
  readonly raise?: (code: string, params?: Readonly<Record<string, unknown>>) => never
  readonly signal?: AbortSignal
}

/** Syncs title input and derived slug. */
export async function runWsTitleChange(ctx: ICtx): Promise<void> {
  const next = String(ctx.detail?.value ?? '')
  ctx.stores.ui.setField('dialogNameError', '')
  // A refusal of the previous name (for example "already exists") no longer describes the new one.
  ctx.stores.ui.setField('dialogError', '')
  ctx.stores.forms.setField('newWorkspaceTitle', next)
  if (!ctx.stores.ui.get().slugTouched && next.trim() !== '') {
    ctx.stores.forms.setField('newWorkspaceId', deriveSlugFromTitle(next, 'ws'))
  }
}

export default defineEffect({ run: 'runWsTitleChange', reads: ['ui'], writes: ['ui', 'forms'] })
