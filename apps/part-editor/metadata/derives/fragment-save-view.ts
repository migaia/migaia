/**
 * Save-as-fragment dialog projection: the names typed so far, the fragment id (filled from the
 * English name until the id is typed), the trimmed title the save writes, and whether the draft is
 * not ready to save yet.
 */
import { defineDerive } from '@migaia/part-host'
import { fragmentDraftReady, fragmentSlug } from '@migaia/part-plugin-studio'
import type { IFragmentDraft } from '../stores/ui.ts'

/** Save-as-fragment dialog view model. */
export function computeFragmentSaveView(stores: {
  readonly ui: { readonly fragmentDraft: IFragmentDraft }
}) {
  /** Draft as typed. */
  const draft = stores.ui.fragmentDraft
  /** Id the dialog shows: the typed id once edited, else the English name slugged. */
  const id = draft.idEdited ? draft.id : fragmentSlug(draft.en)
  return {
    zh: draft.zh,
    en: draft.en,
    id,
    typedId: draft.id,
    idEdited: draft.idEdited,
    titleZh: draft.zh.trim(),
    titleEn: draft.en.trim(),
    blocked: !fragmentDraftReady({ ...draft, id }),
    errorText: draft.error ?? '',
    hasError: (draft.error ?? '') !== ''
  }
}

export default defineDerive({
  reads: ['ui.fragmentDraft'],
  compute: 'computeFragmentSaveView'
})
