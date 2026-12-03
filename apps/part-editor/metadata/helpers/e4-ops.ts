/**
 * Pure helper delegating E4 Phase 1 layout, responsive, interaction-state, and bilingual message
 * utilities to `@migaia/part-plugin-studio`, plus an immutable tree updater and undo-stack
 * aligner.
 */
import { defineHelper } from '@migaia/part-host'
import type { IDraftState, II18nUndoMeta } from '../stores/draft.ts'
import type { INode, IPage } from '../types.ts'

export {
  applyBaseLayoutClassName,
  applyResponsiveLayoutPatch,
  extractThemeSpacingTokens,
  readNodeLayoutView,
  resolveDerivedAriaRole,
  resolveI18nField,
  resolveSupportedStates,
  type ILayoutPatch,
  type ILayoutView,
  type ISpacingTokenOption,
  type IStateEditDetail
} from '@migaia/part-plugin-studio'

/** Replaces the node matching `targetId` inside `node` immutably in O(N). */
export function updateNodeById(
  node: INode,
  targetId: string,
  transform: (n: INode) => INode
): INode {
  if (node.id === targetId) return transform(node)
  if (!node.children || node.children.length === 0) return node
  let changed = false
  const nextChildren = node.children.map((child) => {
    const updated = updateNodeById(child, targetId, transform)
    if (updated !== child) changed = true
    return updated
  })
  return changed ? { ...node, children: nextChildren } : node
}

/** Appends one undo step (`prevPage` + optional `i18nMeta`) keeping `past` and `i18nPast` aligned. */
export function appendHistoryStep(
  draft: IDraftState,
  prevPage: IPage,
  i18nMeta: II18nUndoMeta | null
): {
  readonly past: readonly IPage[]
  readonly future: readonly IPage[]
  readonly i18nPast: readonly (II18nUndoMeta | null)[]
  readonly i18nFuture: readonly (II18nUndoMeta | null)[]
} {
  /** Existing i18n undo array padded with nulls if prior page-only edits preceded it. */
  const aligned =
    draft.i18nPast.length < draft.past.length
      ? [...draft.i18nPast, ...Array<null>(draft.past.length - draft.i18nPast.length).fill(null)]
      : draft.i18nPast.slice(0, draft.past.length)
  return {
    past: [...draft.past, prevPage],
    future: [],
    i18nPast: [...aligned, i18nMeta],
    i18nFuture: []
  }
}

export default defineHelper({})
