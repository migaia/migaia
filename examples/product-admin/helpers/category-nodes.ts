/** Pure lookups over the flat category list shared by the category effects. */
import { defineHelper } from '@migaia/part-host'
import type { ICategoryNode } from '../stores/categories-view.ts'

/** Finds a category node by `id` in O(n). */
export function findCategory(
  nodes: readonly ICategoryNode[],
  id: string
): ICategoryNode | undefined {
  for (const node of nodes) {
    if (node.id === id) return node
  }
  return undefined
}

/** Replaces a single category node by `id` in O(n). */
export function replaceCategory(
  nodes: readonly ICategoryNode[],
  updated: ICategoryNode
): readonly ICategoryNode[] {
  return nodes.map((n) => (n.id === updated.id ? updated : n))
}

/** Returns the previous (`before`) or next sibling of `id` under the same parent, in O(n). */
export function findSibling(
  nodes: readonly ICategoryNode[],
  id: string,
  before: boolean
): ICategoryNode | undefined {
  /** The category being moved. */
  const self = findCategory(nodes, id)
  if (self === undefined) return undefined
  /** Last same-parent node seen before `id`. */
  let previous: ICategoryNode | undefined
  /** True once `id` has been passed. */
  let passed = false
  for (const node of nodes) {
    if (node.parentId !== self.parentId) continue
    if (node.id === id) {
      if (before) return previous
      passed = true
    } else if (passed) return node
    else previous = node
  }
  return undefined
}

export default defineHelper({})
