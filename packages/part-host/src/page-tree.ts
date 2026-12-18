/**
 * Page-tree traversal: which page nodes sit directly under a node. A node's children and the page
 * nodes in its named slots are both part of the page, so walks that generate, check or look up
 * nodes visit both; a `{ part, props }` slot override has no id and is not a page node.
 */
import type { IPageNode, IPartSlotOverride } from './scan-types.ts'

/** Shared empty list returned for a node with nothing under it, so leaf walks allocate nothing. */
const NO_NODES: readonly IPageNode[] = []

/** True when a slot value is a page node (it has an id), not a `{ part, props }` override. */
export function isSlotNode(value: IPageNode | IPartSlotOverride): value is IPageNode {
  return typeof (value as { id?: unknown }).id === 'string'
}

/** Slot a value passes on when it is only a `{ slot: '<name>' }` placeholder. */
export function placeholderSlotOf(value: IPageNode | IPartSlotOverride): string | undefined {
  return (value as { slot?: string }).slot
}

/** Adds to `out` the slots that placeholders at or below `node` stand for. */
export function collectPlaceholderSlots(
  node: IPageNode | IPartSlotOverride,
  out: Set<string>
): void {
  const slot = placeholderSlotOf(node)
  if (slot !== undefined) out.add(slot)
  for (const child of node.children ?? []) collectPlaceholderSlots(child, out)
  for (const value of Object.values((node as IPageNode).slots ?? {}))
    collectPlaceholderSlots(value, out)
}

/** Page nodes held by `node.slots`, in slot declaration order. */
export function slotNodesOf(node: IPageNode): readonly IPageNode[] {
  if (node.slots === undefined) return NO_NODES
  /** Slotted page nodes. */
  const out: IPageNode[] = []
  for (const value of Object.values(node.slots)) if (isSlotNode(value)) out.push(value)
  return out
}

/** Page nodes directly under `node`: its children, then the page nodes in its named slots. */
export function childNodesOf(node: IPageNode): readonly IPageNode[] {
  if (node.slots === undefined) return node.children ?? NO_NODES
  return [...(node.children ?? NO_NODES), ...slotNodesOf(node)]
}
