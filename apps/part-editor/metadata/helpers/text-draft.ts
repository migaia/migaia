/**
 * Bilingual text typed but not yet shown back by the catalog: which values a text field displays
 * while a draft exists, and how a draft is marked committed once its text was written. Shared by
 * the inspector prop rows and the page settings panel.
 */
import { defineHelper } from '@migaia/part-host'
import type { ITextDraft } from '../stores/ui.ts'

/** Catalog values of one text; undefined while the catalog has none. */
type IKnownText = { readonly zh: string | undefined; readonly en: string | undefined }

/** Values a bilingual text field shows and whether they differ from the catalog. */
type IDraftTextValues = { readonly zh: string; readonly en: string; readonly changed: boolean }

/**
 * Values text `name` of owner `ownerId` shows: the typed draft until it is committed; after a
 * commit the catalog text once known, the typed text while the catalog has not loaded it; the
 * catalog text when the draft belongs to another field. `changed` is true only for an uncommitted
 * draft that differs from the catalog.
 */
export function draftTextValues(
  draft: ITextDraft,
  ownerId: string,
  name: string,
  known: IKnownText
): IDraftTextValues {
  if (draft.nodeId !== ownerId || draft.name !== name) {
    return { zh: known.zh ?? '', en: known.en ?? '', changed: false }
  }
  if (draft.committed) {
    return { zh: known.zh ?? draft.zh, en: known.en ?? draft.en, changed: false }
  }
  return {
    zh: draft.zh,
    en: draft.en,
    changed: draft.zh !== (known.zh ?? '') || draft.en !== (known.en ?? '')
  }
}

/**
 * Draft after the text `written` for text `written.name` of owner `ownerId` was committed: marked
 * committed while it still holds that text, unchanged when it belongs to another field or the user
 * typed more during the write.
 */
export function markTextCommitted(
  draft: ITextDraft,
  ownerId: string,
  written: { readonly name: string; readonly zh: string; readonly en: string }
): ITextDraft {
  if (draft.nodeId !== ownerId || draft.name !== written.name) return draft
  if (draft.zh !== written.zh || draft.en !== written.en) return draft
  return { ...draft, committed: true }
}

export default defineHelper({})
