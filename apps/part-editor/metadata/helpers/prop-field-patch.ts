/**
 * Patches the inspector prop rows send that metadata cannot shape itself: a binding picked by its
 * select key, and the text typed into a number input. `normalizePropFieldPatch` turns them into the
 * node patches `patch-node` applies.
 */
import { defineHelper } from '@migaia/part-host'
import type { IPropTextDraft } from '../stores/ui.ts'
import type { IBinding, INodePatch } from '../types.ts'
import { LITERAL } from './selection-rows.ts'

/** Prop row patches carried in metadata form. */
export type IPropFieldPatch =
  | {
      /** Binds prop `name` to the source whose select key is `key`; the fixed value unbinds it. */
      readonly op: 'bind-key'
      readonly name: string
      readonly key: string
    }
  | {
      /**
       * Sets number prop `name` from the typed `text`; empty text sets 0, as the input did, and
       * text that is not a number yet (a lone `-`) writes nothing.
       */
      readonly op: 'prop-number'
      readonly name: string
      readonly text: string
    }

/**
 * Returns the node patch for `patch`, undefined when it writes nothing; any other patch comes back
 * unchanged.
 */
export function normalizePropFieldPatch(
  patch: INodePatch | IPropFieldPatch
): INodePatch | undefined {
  if (patch.op === 'bind-key') {
    return {
      op: 'bind',
      name: patch.name,
      binding: patch.key === LITERAL ? undefined : (JSON.parse(patch.key) as IBinding),
      immediate: true
    }
  }
  if (patch.op === 'prop-number') {
    /** Typed number. */
    const value = Number(patch.text)
    return Number.isFinite(value) ? { op: 'prop', name: patch.name, value } : undefined
  }
  return patch
}

/**
 * Draft after the text `written` for prop `written.name` of node `nodeId` was committed: marked
 * committed while it still holds that text, unchanged when it belongs to another field or the user
 * typed more during the write.
 */
export function markPropTextCommitted(
  draft: IPropTextDraft,
  nodeId: string,
  written: { readonly name: string; readonly zh: string; readonly en: string }
): IPropTextDraft {
  if (draft.nodeId !== nodeId || draft.name !== written.name) return draft
  if (draft.zh !== written.zh || draft.en !== written.en) return draft
  return { ...draft, committed: true }
}

export default defineHelper({})
