/**
 * Declared pure helper unit (`defineHelper`): immutable node structure operations (move, duplicate,
 * wrap-in-fragment, multi-select batch ops) and layer-extras patching (`motion`, `hooks`, `form`,
 * `when`, `template`, chain `when`).
 */
import type { IChain, INode, INodePatch, IPage } from './types.ts'
import { chainOf, clone, collectIds, locate } from './tree.ts'

/** Safely parses a JSON string into a tagged ok/error result. */
export function safeParseJson(
  raw: string
): { readonly ok: true; readonly value: unknown } | { readonly ok: false; readonly error: string } {
  try {
    return { ok: true, value: JSON.parse(raw) }
  } catch (error) {
    return { ok: false, error: error instanceof Error ? error.message : String(error) }
  }
}

/** Allocates a unique node id derived from `base` against an existing `taken` Set in O(k). */
function nextUniqueId(base: string, taken: Set<string>): string {
  /** Clean suffix-free prefix for copied or wrapped nodes. */
  const clean = base.replace(/-\d+$/, '')
  for (let n = 1; ; n += 1) {
    /** Candidate id checked against `taken`. */
    const candidate = `${clean}-${n}`
    if (!taken.has(candidate)) {
      taken.add(candidate)
      return candidate
    }
  }
}

/** Recursively clones a node subtree while assigning fresh unique ids to every descendant. */
function cloneSubtreeWithFreshIds(node: INode, taken: Set<string>): INode {
  /** Deep-cloned copy of the current node. */
  const copy = clone(node)
  copy.id = nextUniqueId(`${node.id}-copy`, taken)
  if (Array.isArray(copy.children)) {
    /** Re-identified children list. */
    const nextChildren: INode[] = []
    for (const child of copy.children) nextChildren.push(cloneSubtreeWithFreshIds(child, taken))
    copy.children = nextChildren
  }
  return copy
}

/**
 * Applies layer-extras patches (`motion`, `hooks`, `form`, `when`, `template`, `agent`, `context`,
 * `chain-when`) to `node`.
 */
export function applyNodeExtrasPatch(node: INode, patch: INodePatch): boolean {
  if (patch.op === 'motion') {
    if (patch.value === undefined) delete node.motion
    else node.motion = patch.value
    return true
  }
  if (patch.op === 'hooks') {
    if (patch.value === undefined || patch.value.length === 0) delete node.hooks
    else node.hooks = [...patch.value]
    return true
  }
  if (patch.op === 'form') {
    if (patch.value === undefined) delete node.form
    else node.form = patch.value
    return true
  }
  if (patch.op === 'when') {
    if (patch.value === undefined) delete node.when
    else node.when = patch.value
    return true
  }
  if (patch.op === 'agent') {
    if (patch.value === undefined) delete node.agent
    else node.agent = patch.value
    return true
  }
  if (patch.op === 'context') {
    if (patch.value === undefined) delete node.context
    else node.context = patch.value
    return true
  }
  if (patch.op === 'template') {
    if (patch.value === undefined) delete node.template
    else node.template = patch.value
    return true
  }
  if (patch.op === 'data') {
    /** Data layer after the change. */
    const data = { ...node.data }
    if (patch.value === undefined) delete data[patch.name]
    else data[patch.name] = patch.value
    if (Object.keys(data).length === 0) delete node.data
    else node.data = data
    return true
  }
  if (patch.op === 'chain-when') {
    /** Existing or starter event chain for `patch.event`. */
    const base: IChain = node.on?.[patch.event] ? chainOf(node.on[patch.event]) : { steps: [] }
    /** Updated event chain carrying the optional `when` condition. */
    const updated: IChain = { ...base }
    if (patch.value === undefined) delete updated.when
    else updated.when = patch.value
    node.on = { ...node.on, [patch.event]: updated }
    return true
  }
  return false
}

/** Computes whether `nodeId` can move up or down among its parent's children. */
export function getSiblingBounds(
  page: IPage,
  nodeId: string
): { readonly canMoveUp: boolean; readonly canMoveDown: boolean } {
  /** Located target node and its parent. */
  const hit = locate(page.root, nodeId)
  if (!hit?.parent || !Array.isArray(hit.parent.children))
    return { canMoveUp: false, canMoveDown: false }
  /** Sibling index of `nodeId`. */
  const index = hit.parent.children.findIndex((c) => c.id === nodeId)
  if (index < 0) return { canMoveUp: false, canMoveDown: false }
  return { canMoveUp: index > 0, canMoveDown: index < hit.parent.children.length - 1 }
}

/** Moves `nodeId` up (`delta = -1`) or down (`delta = 1`) within its parent's children list. */
export function applyMoveNode(page: IPage, nodeId: string, delta: -1 | 1): IPage | undefined {
  /** Deep-cloned draft page. */
  const next = clone(page)
  /** Located target node and its parent. */
  const hit = locate(next.root, nodeId)
  if (!hit?.parent || !Array.isArray(hit.parent.children)) return undefined
  /** Sibling list of `hit.parent`. */
  const siblings = hit.parent.children
  /** Current index of `nodeId`. */
  const idx = siblings.findIndex((c) => c.id === nodeId)
  /** Destination sibling index. */
  const target = idx + delta
  if (idx < 0 || target < 0 || target >= siblings.length) return undefined
  /** Swapped sibling reference. */
  const moved = siblings[idx]
  siblings[idx] = siblings[target]
  siblings[target] = moved
  return next
}

/** Duplicates `nodeId` right after itself inside its parent container with fresh descendant ids. */
export function applyCopyNode(
  page: IPage,
  nodeId: string
): { readonly page: IPage; readonly newId: string } | undefined {
  /** Deep-cloned draft page. */
  const next = clone(page)
  /** Located target node and its parent. */
  const hit = locate(next.root, nodeId)
  if (!hit?.parent || !Array.isArray(hit.parent.children)) return undefined
  /** Existing ids used to guarantee collision-free clone ids. */
  const taken = collectIds(next.root)
  /** Cloned subtree with unique ids. */
  const duplicated = cloneSubtreeWithFreshIds(hit.node, taken)
  /** Insertion index directly after the source node. */
  const idx = hit.parent.children.findIndex((c) => c.id === nodeId)
  if (idx < 0) return undefined
  hit.parent.children = [
    ...hit.parent.children.slice(0, idx + 1),
    duplicated,
    ...hit.parent.children.slice(idx + 1)
  ]
  return { page: next, newId: duplicated.id }
}

/** Wraps `nodeId` inside a container/fragment wrapper node (`shadcn:stack` by default). */
export function applyWrapFragment(
  page: IPage,
  nodeId: string,
  wrapperPart = 'shadcn:stack'
): { readonly page: IPage; readonly wrapperId: string } | undefined {
  /** Deep-cloned draft page. */
  const next = clone(page)
  /** Located target node and its parent. */
  const hit = locate(next.root, nodeId)
  if (!hit?.parent || !Array.isArray(hit.parent.children)) return undefined
  /** Sibling position of the wrapped node. */
  const idx = hit.parent.children.findIndex((c) => c.id === nodeId)
  if (idx < 0) return undefined
  /** Existing ids used to allocate a unique wrapper id. */
  const taken = collectIds(next.root)
  /** Newly created wrapper container id. */
  const wrapperId = nextUniqueId(`${nodeId}-wrap`, taken)
  /** Wrapper node enclosing `hit.node`. */
  const wrapper: INode = {
    id: wrapperId,
    part: wrapperPart,
    props: { gap: '2' },
    children: [hit.node]
  }
  hit.parent.children[idx] = wrapper
  return { page: next, wrapperId }
}

/**
 * Runs a batch structure operation (`delete`, `duplicate`, `move-up`, `move-down`) across
 * `nodeIds`.
 */
export function applyBatchNodes(
  page: IPage,
  nodeIds: readonly string[],
  action: 'delete' | 'duplicate' | 'move-up' | 'move-down'
): { readonly page: IPage; readonly selectedIds: readonly string[] } | undefined {
  if (nodeIds.length === 0) return undefined
  /** Working draft updated across each targeted node. */
  let current = clone(page)
  /** Resulting selected ids after applying the batch action. */
  const nextSelected: string[] = []
  /** Tracks whether at least one node mutation succeeded. */
  let changed = false

  if (action === 'delete') {
    /** Set of ids scheduled for removal (root excluded). */
    const removeSet = new Set(nodeIds.filter((id) => id !== current.root.id))
    for (const id of removeSet) {
      const hit = locate(current.root, id)
      if (hit?.parent?.children) {
        hit.parent.children = hit.parent.children.filter((c) => c.id !== id)
        changed = true
      }
    }
    return changed ? { page: current, selectedIds: [current.root.id] } : undefined
  }

  for (const id of nodeIds) {
    if (action === 'duplicate') {
      const copied = applyCopyNode(current, id)
      if (copied) {
        current = copied.page
        nextSelected.push(copied.newId)
        changed = true
      }
    } else {
      const moved = applyMoveNode(current, id, action === 'move-up' ? -1 : 1)
      if (moved) {
        current = moved
        nextSelected.push(id)
        changed = true
      }
    }
  }
  return changed ? { page: current, selectedIds: nextSelected } : undefined
}
