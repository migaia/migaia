/** Updates `forms.copyTargetTitle` and auto-derives `forms.copyTargetProject` until manually edited. */
import { defineEffect } from '@migaia/part-host'
import { writeField, type IMutableStore } from '../helpers/action-utils.ts'
import { deriveSlugFromTitle } from '../helpers/nav.ts'

type ICtx = {
  readonly detail?: { readonly value?: string }
  readonly stores: { readonly ui: IMutableStore; readonly forms: IMutableStore }
  readonly resources?: Readonly<Record<string, unknown>>
  readonly raise?: (code: string, params?: Readonly<Record<string, unknown>>) => never
  readonly signal?: AbortSignal
}

/** Syncs title input and derived slug. */
export async function runCopyTitleChange(ctx: ICtx): Promise<void> {
  const next = String(ctx.detail?.value ?? '')
  writeField(ctx.stores.ui, 'dialogNameError', '')
  writeField(ctx.stores.forms, 'copyTargetTitle', next)
  if (!ctx.stores.ui.get().slugTouched && next.trim() !== '') {
    writeField(ctx.stores.forms, 'copyTargetProject', deriveSlugFromTitle(next, 'copy'))
  }
}

export default defineEffect({ run: 'runCopyTitleChange', reads: ['ui'], writes: ['ui', 'forms'] })
