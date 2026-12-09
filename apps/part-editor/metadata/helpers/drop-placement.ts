/** Where a dropped part goes: into a container, or right after the leaf it was dropped on. */
import { defineHelper } from '@migaia/part-host'
import type { IPage } from '../types.ts'
import { locate, lookupPart, type buildPartLookup } from './tree.ts'

/** Resolves container parent id and sibling insertion index (`undefined` = append last child). */
export function resolveDropPlacement(
  page: IPage,
  partLookup: ReturnType<typeof buildPartLookup>,
  targetId: string
): { readonly parentId: string; readonly insertIndex: number | undefined } {
  /** Located drop target node and its parent container. */
  const located = locate(page.root, targetId)
  /** Declared part config of the drop target node. */
  const targetPart = located ? lookupPart(partLookup, located.node.part) : undefined
  if (targetPart?.config?.container === true) {
    return { parentId: targetId, insertIndex: undefined }
  }
  if (located?.parent) {
    /** Index of the dropped-on leaf inside its parent's children. */
    const siblings = located.parent.children ?? []
    const leafIndex = siblings.findIndex((c) => c.id === located.node.id)
    return {
      parentId: located.parent.id,
      insertIndex: leafIndex >= 0 ? leafIndex + 1 : undefined
    }
  }
  return { parentId: page.root.id, insertIndex: undefined }
}

export default defineHelper({})
