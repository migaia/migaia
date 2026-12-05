/**
 * Places a text the server stored onto the draft page as it is now. A text commit waits for the
 * server; the node can be edited meanwhile (a binding, a drop). Reading the whole stored page back
 * would drop those edits, so only the edited text slot is copied from it: the prop, the `aria-*`
 * entry or the event chain the text lives in.
 */
import { defineHelper } from '@migaia/part-host'
import { applyNodePatch } from './draft-ops.ts'
import { appendHistoryStep } from './e4-ops.ts'
import { locate } from './tree.ts'
import type { IDraftState, II18nUndoMeta } from '../stores/draft.ts'
import type { IChain, INode, INodePatch, IPage } from '../types.ts'

/** Slot of a text edit: its kind, prop or aria name, and the event of a step text. */
export type IStoredTextSlot = {
  readonly kind: 'prop' | 'aria' | 'step'
  readonly name: string
  readonly event?: string
}

/** Patch that sets the slot `slot` of a node to its value on `stored`. */
function slotPatch(stored: INode, slot: IStoredTextSlot): INodePatch {
  if (slot.kind === 'step') {
    /** Event whose chain holds the step text. */
    const event = slot.event ?? ''
    return { op: 'event-chain', event, chain: stored.on?.[event] as IChain | undefined }
  }
  if (slot.kind === 'aria') return { op: 'aria', name: slot.name, value: stored.aria?.[slot.name] }
  return { op: 'prop', name: slot.name, value: stored.props?.[slot.name] }
}

/**
 * Draft page `current` with the text slot `slot` of node `nodeId` taken from `stored`, the page the
 * server returned after the text edit. The server may not hold edits made on the draft before or
 * while the text was written (a page write still pending), so `stored` alone would drop them.
 * Without a draft page the stored page is used; when the draft shows another page or either page
 * lacks the node, `current` stays.
 */
export function pageWithStoredText(
  current: IPage | undefined,
  stored: IPage,
  nodeId: string,
  slot: IStoredTextSlot
): IPage {
  if (current === undefined) return stored
  if (current.id !== stored.id) return current
  /** Node as the server stores it after the edit. */
  const storedNode = locate(stored.root, nodeId)?.node
  if (storedNode === undefined) return current
  return applyNodePatch(current, nodeId, slotPatch(storedNode, slot)) ?? current
}

/** True when draft page `landed` holds edits `stored` lacks, so it must be written again. */
export function holdsUnstoredEdits(landed: IPage | undefined, stored: IPage): landed is IPage {
  return (
    landed !== undefined &&
    landed.id === stored.id &&
    JSON.stringify(landed) !== JSON.stringify(stored)
  )
}

/** Text edit that landed on the server: its node, its slot and the undo record of the edit. */
export type ILandedText = {
  readonly nodeId: string
  readonly slot: IStoredTextSlot
  readonly undoMeta: II18nUndoMeta | null
}

/**
 * Draft `draft` after text edit `landed` was stored: the draft page before it becomes one undo step
 * (`prevPage` when there is none), and the page takes the stored text slot from `stored`.
 */
export function draftWithStoredText(
  draft: IDraftState,
  prevPage: IPage,
  stored: IPage,
  landed: ILandedText
): IDraftState {
  return {
    ...draft,
    ...appendHistoryStep(draft, draft.page ?? prevPage, landed.undoMeta),
    page: pageWithStoredText(draft.page, stored, landed.nodeId, landed.slot)
  }
}

export default defineHelper({})
