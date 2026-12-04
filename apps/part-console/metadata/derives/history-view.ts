import { defineDerive } from '@migaia/part-host'

/**
 * Computes history page state that metadata cannot read straight from a store: whether the restore
 * confirmation is open, which the ui store keeps as the pending version id ('' when closed).
 */
export function computeHistoryView(stores: {
  readonly ui: { readonly restoreVersionId: string }
}): { readonly restoreOpen: boolean } {
  return { restoreOpen: stores.ui.restoreVersionId !== '' }
}

export default defineDerive({
  reads: ['ui'],
  compute: 'computeHistoryView'
})
