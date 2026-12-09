/**
 * Page shown after a server edit command read the page back. The command runs on the page as the
 * draft held it (`base`); the user may edit the draft while it runs. Taking the stored page alone
 * would drop those edits, so the stored page keeps, from the draft as it is now (`current`): the
 * own fields of every node edited meanwhile, the nodes added meanwhile, the absence of nodes
 * removed meanwhile, and page fields changed meanwhile.
 */
import { defineHelper } from '@migaia/part-host'
import type { INode, IPage } from '../types.ts'

/** Nodes of one page by id. */
type INodeIndex = Map<string, INode>

/** Indexes `node` and every node below it (children and slots) into `index`. */
function indexNodes(node: INode, index: INodeIndex): INodeIndex {
  index.set(node.id, node)
  for (const child of node.children ?? []) indexNodes(child, index)
  for (const slot of Object.values(node.slots ?? {})) indexNodes(slot, index)
  return index
}

/** JSON of the fields of `value` other than the keys in `skip`, for an equality check. */
function ownJson(value: object, skip: readonly string[]): string {
  return JSON.stringify(Object.entries(value).filter(([key]) => !skip.includes(key)))
}

/** Keys of a node that hold other nodes (a fixed pair); its own fields are all the others. */
const NODE_TREE_KEYS = ['children', 'slots'] as const

/** Indexes of the base and the current draft page. */
type IMergeIndexes = { readonly base: INodeIndex; readonly current: INodeIndex }

/** True when the node `id` exists in `index` or did not exist in the base page. */
function kept(id: string, idx: IMergeIndexes): boolean {
  return idx.current.has(id) || !idx.base.has(id)
}

/** Stored node `node` merged with the draft edits made since the base page. */
function mergeNode(node: INode, idx: IMergeIndexes): INode {
  /** The node as the draft holds it now. */
  const mine = idx.current.get(node.id)
  /** The node as it was when the command started. */
  const before = idx.base.get(node.id)
  /** Own fields edited meanwhile, taken from the draft. */
  const edited =
    mine !== undefined &&
    before !== undefined &&
    ownJson(mine, NODE_TREE_KEYS) !== ownJson(before, NODE_TREE_KEYS)
  /** Node with the draft's own fields when they were edited. */
  const own: INode = edited ? { ...mine, children: node.children, slots: node.slots } : { ...node }
  if (node.children !== undefined || mine?.children !== undefined)
    own.children = mergeChildren(node, mine, idx)
  if (node.slots !== undefined) own.slots = mergeSlots(node.slots, idx)
  if (own.children === undefined) delete own.children
  if (own.slots === undefined) delete own.slots
  return own
}

/** Children of stored node `node`: merged, without nodes removed meanwhile, plus nodes added. */
function mergeChildren(node: INode, mine: INode | undefined, idx: IMergeIndexes): INode[] {
  /** Stored children still in the draft. */
  const children = (node.children ?? [])
    .filter((c) => kept(c.id, idx))
    .map((c) => mergeNode(c, idx))
  /** Ids of the stored children, to tell a node added meanwhile from one the server placed. */
  const stored = new Set((node.children ?? []).map((c) => c.id))
  /** Nodes added to this parent meanwhile (in neither the base nor the stored page), by index. */
  const added = new Map<number, INode>()
  for (const [at, child] of (mine?.children ?? []).entries()) {
    if (!idx.base.has(child.id) && !stored.has(child.id)) added.set(at, child)
  }
  if (added.size === 0) return children
  /** Merged children with the added nodes at the indexes they have in the draft. */
  const out: INode[] = []
  /** Next merged child to place. */
  let next = 0
  for (let at = 0; at < children.length + added.size; at++) {
    out.push(added.get(at) ?? (children[next++] as INode))
  }
  return out
}

/** Slots of a stored node, each merged, without slot nodes removed meanwhile. */
function mergeSlots(
  slots: Readonly<Record<string, INode>>,
  idx: IMergeIndexes
): Record<string, INode> {
  /** Merged slots. */
  const out: Record<string, INode> = {}
  for (const [name, slot] of Object.entries(slots))
    if (kept(slot.id, idx)) out[name] = mergeNode(slot, idx)
  return out
}

/**
 * Page to show after a server edit stored `stored`, run on `base` while the draft now holds
 * `current`: `stored` when the draft did not change, the draft itself when it shows another page.
 */
export function landedPage(base: IPage, current: IPage | undefined, stored: IPage): IPage {
  if (current === undefined || current === base) return stored
  if (current.id !== stored.id) return current
  /** Indexes of the base and the current page. */
  const idx = {
    base: indexNodes(base.root, new Map()),
    current: indexNodes(current.root, new Map())
  }
  /** Page fields edited meanwhile win over the stored ones. */
  const fields =
    ownJson(current, ['root']) !== ownJson(base, ['root']) ? { ...stored, ...current } : stored
  return { ...fields, root: mergeNode(stored.root, idx) }
}

export default defineHelper({})
