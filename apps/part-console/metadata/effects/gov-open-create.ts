/** Opens the Governance asset authoring modal with a pre-filled `defineXXX` template. */
import { buildDefineTemplate, defineEffect } from '@migaia/part-host'
import { type IMutableStore } from '../helpers/action-utils.ts'
import { isJsonMaterialKind, jsonDraftTemplate } from '../helpers/gov-json-draft.ts'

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
  ctx.stores.ui.setField('govEditMode', 'create')
  ctx.stores.ui.setField('govDetailTab', 'structured')
  ctx.stores.ui.setField('govDraftId', '')
  ctx.stores.ui.setField('govDraftName', '')
  ctx.stores.ui.setField('govDraftKind', activeKind)
  ctx.stores.ui.setField('govDraftVersion', '0.1.0')
  /** Id the template names. */
  const draftId = `my-${activeKind}`
  ctx.stores.ui.setField(
    'govDraftSpec',
    isJsonMaterialKind(activeKind)
      ? jsonDraftTemplate(activeKind, draftId)
      : buildDefineTemplate(activeKind, draftId)
  )
  ctx.stores.ui.setField('dialogNameError', '')
  ctx.stores.ui.setField('dialogSlugError', '')
  ctx.stores.ui.setField('govListDraft', { field: '', text: '' })
  ctx.stores.ui.setField('govEditorOpen', true)
}

export default defineEffect({ run: 'runGovOpenCreate', reads: ['ui'], writes: ['ui'] })
