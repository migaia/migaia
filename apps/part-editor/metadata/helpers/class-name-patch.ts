/** Node patches of the inspector, including the `className` patch that only sets a node's classes. */
import { defineHelper } from '@migaia/part-host'
import type { INode, INodePatch, IPage } from '../types.ts'
import { applyNodePatch } from './draft-ops.ts'

/** Returns a new node tree with `className` updated on `targetId`. */
function patchNodeClassName(node: INode, targetId: string, value: string): INode {
  if (node.id === targetId) {
    const trimmed = value.trim()
    const next = { ...(node as Record<string, unknown>) }
    if (trimmed === '') delete next.className
    else next.className = trimmed
    return next as INode
  }
  if (!node.children || node.children.length === 0) return node
  let changed = false
  const nextChildren = node.children.map((child) => {
    const updated = patchNodeClassName(child, targetId, value)
    if (updated !== child) changed = true
    return updated
  })
  return changed ? { ...node, children: nextChildren } : node
}

/** Applies either a standard `INodePatch` or a `className` patch to `page`. */
export function applyPatchOrClassName(
  page: IPage,
  selectedId: string,
  patch: INodePatch | { readonly op: 'className'; readonly value?: string }
): IPage | undefined {
  if (patch.op === 'className') {
    const nextRoot = patchNodeClassName(page.root, selectedId, String(patch.value ?? ''))
    return nextRoot === page.root ? page : { ...page, root: nextRoot }
  }
  return applyNodePatch(page, selectedId, patch)
}

export default defineHelper({})
