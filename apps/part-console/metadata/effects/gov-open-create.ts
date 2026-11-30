/** Opens the Governance asset authoring modal with a pre-filled `defineXXX` template. */
import { buildDefineTemplate, defineEffect } from '@migaia/part-host'
import { writeField, type IMutableStore } from '../helpers/action-utils.ts'

type ICtx = {
  readonly stores: { readonly ui: IMutableStore }
  readonly detail?: Readonly<Record<string, unknown>>
  readonly resources?: Readonly<Record<string, unknown>>
  readonly raise?: (code: string, params?: Readonly<Record<string, unknown>>) => never
  readonly signal?: AbortSignal
}

/** Initializes create-mode governance draft fields and opens the editor dialog. */
export async function runGovOpenCreate(ctx: ICtx): Promise<void> {
  const u = ctx.stores.ui.get()
  const domain = String(u.assetDomain ?? 'theme-preset')
  const activeKind =
    String(u.assetKindFilter ?? 'all') !== 'all'
      ? String(u.assetKindFilter)
      : domain === 'theme-preset'
        ? 'theme'
        : domain === 'state-logic'
          ? 'model'
          : domain === 'ui-layout'
            ? 'part'
            : 'errors'
  writeField(ctx.stores.ui, 'govEditMode', 'create')
  writeField(ctx.stores.ui, 'govDraftId', '')
  writeField(ctx.stores.ui, 'govDraftName', '')
  writeField(ctx.stores.ui, 'govDraftKind', activeKind)
  writeField(ctx.stores.ui, 'govDraftVersion', '0.1.0')
  writeField(ctx.stores.ui, 'govDraftSpec', buildDefineTemplate(activeKind, `my-${activeKind}`))
  writeField(ctx.stores.ui, 'dialogNameError', '')
  writeField(ctx.stores.ui, 'dialogSlugError', '')
  writeField(ctx.stores.ui, 'govEditorOpen', true)
}

export default defineEffect({ run: 'runGovOpenCreate', reads: ['ui'], writes: ['ui'] })
