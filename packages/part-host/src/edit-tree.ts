/**
 * Pure deterministic page-tree mutation operations (`framework/edit-tree.ts`): Shared by CLI
 * `partom edit`, MCP `edit_node`, and Studio `POST /__part/edit`. Operates on cloned mutable page
 * trees with O(n) single-pass traversal and coded errors.
 */
import { collectPlaceholderSlots } from './page-tree.ts'
import type { IPageNode } from './scan-types.ts'
import { createHostError, HostErrorCode } from './error-code.ts'
import type { IPage } from './scan.ts'
import { hostErrorText } from './text.ts'

/** Mutable representation of a page node used during one atomic edit transaction. */
export type IMutablePageNode = {
  id: string
  part: string
  fragment?: string
  slot?: string
  slots?: Record<string, unknown>
  props?: Record<string, unknown>
  children?: IMutablePageNode[]
  [key: string]: unknown
}

/** Mutable representation of a page JSON document. */
export type IMutablePage = Omit<IPage, 'root'> & {
  root: IMutablePageNode
}

/** Supported declarative node layer keys editable via `set-layer`. */
export const NODE_LAYER_KEYS = {
  motion: 'motion',
  hooks: 'hooks',
  boundary: 'boundary',
  form: 'form',
  when: 'when',
  template: 'template',
  bind: 'bind',
  on: 'on',
  aria: 'aria',
  attrs: 'attrs',
  data: 'data',
  style: 'style',
  className: 'className',
  layout: 'layout',
  responsive: 'responsive',
  states: 'states',
  behavior: 'behavior',
  stores: 'stores',
  agent: 'agent',
  /** Id of the context unit the node provides to its subtree. */
  context: 'context'
} as const

/** Union of all node layer keys supported by `set-layer`. */
export type INodeLayerKey = keyof typeof NODE_LAYER_KEYS

/** Location of a node within a mutable page tree. */
export type INodeLocation = {
  readonly node: IMutablePageNode
  readonly parent?: IMutablePageNode
  /** Index in `parent.children`, or `-1` for the root and for a slotted node. */
  readonly index: number
  /** Slot of `parent` holding the node (`parent.slots[slot]`) when it is not a child. */
  readonly slot?: string
}

/**
 * Slot names a node accepts: its part's declared `slots`, or the slot keys of the fragment it
 * instantiates; `undefined` when its part or fragment is unknown.
 */
export type ISlotCatalog = (node: IMutablePageNode) => readonly string[] | undefined

/** Output of one pure page-tree edit operation. */
export type ITreeEditOutcome = {
  readonly page: IMutablePage
  readonly affectedIds: readonly string[]
  /**
   * Value replaced by a single-value edit (`set-prop` with `name`, `set-layer`), for undo; `null`
   * when the prop or layer was absent.
   */
  readonly previousValue?: unknown
  /** Replaced value per touched node id of a `batch-nodes` edit, for one-step undo. */
  readonly previousValues?: Readonly<Record<string, unknown>>
  readonly createdFragment?: {
    readonly id: string
    readonly definition: Record<string, unknown>
  }
}

/** Deep-clones a JSON-compatible value without shared references. */
export function cloneJson<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T
}

/** Undo copy of a replaced value: a deep clone, or `null` when there was none. */
function previousOf(value: unknown): unknown {
  return value === undefined ? null : cloneJson(value)
}

/**
 * The node a slot holds, or `undefined` for a `{ part, props }` override, which has no id and is
 * not an editable node.
 */
function slottedNode(value: unknown): IMutablePageNode | undefined {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) return undefined
  /** Candidate node id. */
  const id = (value as { id?: unknown }).id
  return typeof id === 'string' && id.length > 0 ? (value as IMutablePageNode) : undefined
}

/** Collects every node id in a subtree, children and slotted nodes, into `out` in O(n) time. */
export function collectNodeIds(node: IMutablePageNode, out: Set<string>): void {
  out.add(node.id)
  for (const child of node.children ?? []) {
    collectNodeIds(child, out)
  }
  for (const value of Object.values(node.slots ?? {})) {
    /** Editable node held by the slot. */
    const slotted = slottedNode(value)
    if (slotted !== undefined) collectNodeIds(slotted, out)
  }
}

/** Finds a node and its parent with its child index or slot in a page tree in O(n) time. */
export function locateNode(
  root: IMutablePageNode,
  targetId: string,
  parent?: IMutablePageNode,
  index = -1,
  slot?: string
): INodeLocation | undefined {
  if (root.id === targetId)
    return slot === undefined ? { node: root, parent, index } : { node: root, parent, index, slot }
  /** Child list of the current node. */
  const children = root.children ?? []
  for (let i = 0; i < children.length; i += 1) {
    /** Recursive match within child `i`. */
    const found = locateNode(children[i], targetId, root, i)
    if (found !== undefined) return found
  }
  for (const [name, value] of Object.entries(root.slots ?? {})) {
    /** Editable node held by slot `name`. */
    const slotted = slottedNode(value)
    /** Recursive match within the slotted node. */
    const found = slotted === undefined ? undefined : locateNode(slotted, targetId, root, -1, name)
    if (found !== undefined) return found
  }
  return undefined
}

/** True when `candidateId` equals `node.id` or appears among its children or slotted nodes. */
export function isDescendant(node: IMutablePageNode, candidateId: string): boolean {
  if (node.id === candidateId) return true
  for (const child of node.children ?? []) {
    if (isDescendant(child, candidateId)) return true
  }
  for (const value of Object.values(node.slots ?? {})) {
    /** Editable node held by the slot. */
    const slotted = slottedNode(value)
    if (slotted !== undefined && isDescendant(slotted, candidateId)) return true
  }
  return false
}

/** Detaches a located non-root node from its parent's children or slot. */
function detachNode(loc: INodeLocation): void {
  if (loc.parent === undefined) return
  if (loc.slot === undefined) {
    loc.parent.children?.splice(loc.index, 1)
    return
  }
  /** Slots of the parent, which hold the node. */
  const slots = loc.parent.slots ?? {}
  delete slots[loc.slot]
  if (Object.keys(slots).length === 0) delete loc.parent.slots
}

/** Puts `next` where a located node sits: the page root, its child index or its slot. */
function replaceAt(page: IMutablePage, loc: INodeLocation, next: IMutablePageNode): void {
  if (loc.parent === undefined) page.root = next
  else if (loc.slot !== undefined) fillSlot(loc.parent, loc.slot, next)
  else if (loc.parent.children !== undefined) loc.parent.children[loc.index] = next
}

/** Puts `node` into slot `slot` of `parent`, creating the slot map when absent. */
function fillSlot(parent: IMutablePageNode, slot: string, node: IMutablePageNode): void {
  if (parent.slots === undefined) parent.slots = {}
  parent.slots[slot] = node
}

/** Reads the optional `slot` of a payload; an empty or non-string value is no slot. */
function payloadSlot(payload: Readonly<Record<string, unknown>>): string | undefined {
  return typeof payload.slot === 'string' && payload.slot.length > 0 ? payload.slot : undefined
}

/**
 * Refuses putting a node into slot `slot` of `parent` unless the catalog says the parent accepts
 * the slot and the slot is empty (or already holds `movingId`). Runs before any mutation.
 */
function assertSlotOpen(
  command: string,
  parent: IMutablePageNode,
  slot: string,
  catalog: ISlotCatalog | undefined,
  movingId?: string
): void {
  if (catalog === undefined) {
    throw createHostError(
      HostErrorCode.EDIT_INVALID_COMMAND,
      hostErrorText.editInvalidCommand(command, 'slot edits need the scanned project catalog')
    )
  }
  /** Slots the parent's part or fragment declares. */
  const declared = catalog(parent) ?? []
  if (!declared.includes(slot)) {
    throw createHostError(
      HostErrorCode.EDIT_INVALID_COMMAND,
      hostErrorText.editInvalidCommand(
        command,
        hostErrorText.undeclaredSlot(parent.id, slot, declared)
      )
    )
  }
  /** Node already in the slot. */
  const occupant = slottedNode(parent.slots?.[slot])
  if (parent.slots?.[slot] !== undefined && (occupant === undefined || occupant.id !== movingId)) {
    throw createHostError(
      HostErrorCode.EDIT_INVALID_COMMAND,
      hostErrorText.editInvalidCommand(
        command,
        `slot "${slot}" of "${parent.id}" already holds "${occupant?.id ?? 'a part override'}"`
      )
    )
  }
}

/** Generates a collision-free node id derived from `base` and registers it in `usedIds`. */
function allocateNodeId(base: string, usedIds: Set<string>): string {
  if (!usedIds.has(base)) {
    usedIds.add(base)
    return base
  }
  /** Monotonic suffix counter to avoid collisions. */
  let suffix = 2
  while (usedIds.has(`${base}-${suffix}`)) suffix += 1
  /** Unique generated id. */
  const unique = `${base}-${suffix}`
  usedIds.add(unique)
  return unique
}

/** Assigns fresh unique ids across a cloned subtree in O(n) time. */
function reidSubtree(node: IMutablePageNode, usedIds: Set<string>, explicitRootId?: string): void {
  node.id = allocateNodeId(explicitRootId ?? `${node.id}-copy`, usedIds)
  for (const child of node.children ?? []) {
    reidSubtree(child, usedIds)
  }
  for (const value of Object.values(node.slots ?? {})) {
    /** Editable node held by the slot. */
    const slotted = slottedNode(value)
    if (slotted !== undefined) reidSubtree(slotted, usedIds)
  }
}

/** Reads a required non-empty string field from an edit payload. */
export function requireString(
  payload: Readonly<Record<string, unknown>>,
  field: string,
  command: string
): string {
  /** Candidate field value. */
  const value = payload[field]
  if (typeof value !== 'string' || value.length === 0) {
    throw createHostError(
      HostErrorCode.EDIT_INVALID_COMMAND,
      hostErrorText.editInvalidCommand(command, `missing required string "${field}"`)
    )
  }
  return value
}

/**
 * Inserts a new node into `parentId`'s children at optional `index` (or immediately after
 * `afterNodeId`), or into its declared, empty slot `slot`.
 */
function applyAddNode(
  page: IMutablePage,
  payload: Readonly<Record<string, unknown>>,
  catalog: ISlotCatalog | undefined
): ITreeEditOutcome {
  /** Slot of the parent receiving the node, when not a child. */
  const slot = payloadSlot(payload)
  /** Optional sibling node id after which the new node should be inserted. */
  const afterNodeId =
    typeof payload.afterNodeId === 'string' && payload.afterNodeId.length > 0
      ? payload.afterNodeId
      : undefined
  /** Raw node object to insert. */
  const rawNode = payload.node
  if (rawNode === null || typeof rawNode !== 'object' || Array.isArray(rawNode)) {
    throw createHostError(
      HostErrorCode.EDIT_INVALID_COMMAND,
      hostErrorText.editInvalidCommand('add-node', 'missing required object "node"')
    )
  }
  /** Cloned candidate node to insert. */
  const nextNode = cloneJson(rawNode as IMutablePageNode)
  if (typeof nextNode.id !== 'string' || nextNode.id.length === 0) {
    throw createHostError(
      HostErrorCode.EDIT_INVALID_COMMAND,
      hostErrorText.editInvalidCommand('add-node', 'node.id must be a non-empty string')
    )
  }
  /** Existing node ids across the page to enforce uniqueness. */
  const usedIds = new Set<string>()
  collectNodeIds(page.root, usedIds)
  if (usedIds.has(nextNode.id)) {
    throw createHostError(
      HostErrorCode.EDIT_INVALID_COMMAND,
      hostErrorText.editInvalidCommand('add-node', `node "${nextNode.id}" already exists`)
    )
  }
  if (afterNodeId !== undefined && slot === undefined) {
    /** Located sibling node after which `nextNode` will be spliced. */
    const afterLoc = locateNode(page.root, afterNodeId)
    if (afterLoc === undefined) {
      throw createHostError(
        HostErrorCode.EDIT_TARGET_NOT_FOUND,
        hostErrorText.editTargetNotFound('node', afterNodeId)
      )
    }
    if (afterLoc.parent === undefined || afterLoc.slot !== undefined) {
      throw createHostError(
        HostErrorCode.EDIT_INVALID_COMMAND,
        hostErrorText.editInvalidCommand(
          'add-node',
          afterLoc.parent === undefined
            ? 'cannot insert sibling after page root node'
            : `"${afterNodeId}" fills a slot, which holds one node`
        )
      )
    }
    /** Mutable sibling children array on the target parent. */
    const siblings = afterLoc.parent.children ?? (afterLoc.parent.children = [])
    siblings.splice(afterLoc.index + 1, 0, nextNode)
    return { page, affectedIds: [nextNode.id] }
  }
  /** Target parent node id. */
  const parentId = requireString(payload, 'parentId', 'add-node')
  /** Located parent container node. */
  const parentLoc = locateNode(page.root, parentId)
  if (parentLoc === undefined) {
    throw createHostError(
      HostErrorCode.EDIT_TARGET_NOT_FOUND,
      hostErrorText.editTargetNotFound('node', parentId)
    )
  }
  if (slot !== undefined) {
    assertSlotOpen('add-node', parentLoc.node, slot, catalog)
    fillSlot(parentLoc.node, slot, nextNode)
    return { page, affectedIds: [nextNode.id] }
  }
  /** Mutable children array of the parent node. */
  const children = parentLoc.node.children ?? (parentLoc.node.children = [])
  /** Clamped insertion index. */
  const rawIdx = typeof payload.index === 'number' ? payload.index : children.length
  const insertIdx = Math.max(0, Math.min(children.length, Math.trunc(rawIdx)))
  children.splice(insertIdx, 0, nextNode)
  return { page, affectedIds: [nextNode.id] }
}

/** Removes a non-root node from its parent's children. */
function applyRemoveNode(
  page: IMutablePage,
  payload: Readonly<Record<string, unknown>>
): ITreeEditOutcome {
  /** Target node id to remove. */
  const nodeId = requireString(payload, 'nodeId', 'remove-node')
  /** Location of `nodeId` in the tree. */
  const loc = locateNode(page.root, nodeId)
  if (loc === undefined) {
    throw createHostError(
      HostErrorCode.EDIT_TARGET_NOT_FOUND,
      hostErrorText.editTargetNotFound('node', nodeId)
    )
  }
  if (loc.parent === undefined) {
    throw createHostError(
      HostErrorCode.EDIT_INVALID_COMMAND,
      hostErrorText.editInvalidCommand('remove-node', 'cannot remove page root node')
    )
  }
  detachNode(loc)
  return { page, affectedIds: [nodeId] }
}

/**
 * Reorders a node within its parent (`delta` or `index`), reparents it under `parentId`, or puts it
 * into the parent's declared, empty slot `slot`. Every check runs before the node is detached.
 */
function applyMoveNode(
  page: IMutablePage,
  payload: Readonly<Record<string, unknown>>,
  catalog: ISlotCatalog | undefined
): ITreeEditOutcome {
  /** Destination slot, when the node goes into a slot instead of the children. */
  const slot = payloadSlot(payload)
  /** Target node id to move. */
  const nodeId = requireString(payload, 'nodeId', 'move-node')
  /** Current location of `nodeId`. */
  const loc = locateNode(page.root, nodeId)
  if (loc === undefined) {
    throw createHostError(
      HostErrorCode.EDIT_TARGET_NOT_FOUND,
      hostErrorText.editTargetNotFound('node', nodeId)
    )
  }
  if (loc.parent === undefined) {
    throw createHostError(
      HostErrorCode.EDIT_INVALID_COMMAND,
      hostErrorText.editInvalidCommand('move-node', 'cannot move page root node')
    )
  }
  /** Target parent id (defaults to current parent for in-place reorder). */
  const targetParentId =
    typeof payload.parentId === 'string' && payload.parentId.length > 0
      ? payload.parentId
      : loc.parent.id
  if (isDescendant(loc.node, targetParentId)) {
    throw createHostError(
      HostErrorCode.EDIT_INVALID_COMMAND,
      hostErrorText.editInvalidCommand(
        'move-node',
        `cannot move "${nodeId}" into its own descendant "${targetParentId}"`
      )
    )
  }
  /** Destination parent node location. */
  const destLoc = locateNode(page.root, targetParentId)
  if (destLoc === undefined) {
    throw createHostError(
      HostErrorCode.EDIT_TARGET_NOT_FOUND,
      hostErrorText.editTargetNotFound('parent node', targetParentId)
    )
  }
  if (slot !== undefined) {
    assertSlotOpen('move-node', destLoc.node, slot, catalog, nodeId)
    detachNode(loc)
    fillSlot(destLoc.node, slot, loc.node)
    return { page, affectedIds: [nodeId] }
  }
  /** Original index before detachment. */
  const oldIndex = loc.index
  detachNode(loc)
  /** Destination children array. */
  const destChildren = destLoc.node.children ?? (destLoc.node.children = [])
  /** Computed destination insertion index. */
  let nextIndex = destChildren.length
  if (typeof payload.index === 'number') {
    nextIndex = Math.max(0, Math.min(destChildren.length, Math.trunc(payload.index)))
  } else if (
    typeof payload.delta === 'number' &&
    loc.slot === undefined &&
    destLoc.node.id === loc.parent.id
  ) {
    nextIndex = Math.max(0, Math.min(destChildren.length, oldIndex + Math.trunc(payload.delta)))
  }
  destChildren.splice(nextIndex, 0, loc.node)
  return { page, affectedIds: [nodeId] }
}

/** Clones a node subtree with fresh unique ids and inserts it into the parent (or `parentId`). */
function applyCopyNode(
  page: IMutablePage,
  payload: Readonly<Record<string, unknown>>
): ITreeEditOutcome {
  /** Source node id to duplicate. */
  const nodeId = requireString(payload, 'nodeId', 'copy-node')
  /** Source node location. */
  const loc = locateNode(page.root, nodeId)
  if (loc === undefined) {
    throw createHostError(
      HostErrorCode.EDIT_TARGET_NOT_FOUND,
      hostErrorText.editTargetNotFound('node', nodeId)
    )
  }
  /** Target parent id (defaults to source node's parent). */
  const targetParentId =
    typeof payload.parentId === 'string' && payload.parentId.length > 0
      ? payload.parentId
      : loc.parent?.id
  if (targetParentId === undefined) {
    throw createHostError(
      HostErrorCode.EDIT_INVALID_COMMAND,
      hostErrorText.editInvalidCommand(
        'copy-node',
        'cannot copy root node without an explicit parentId'
      )
    )
  }
  /** Destination parent location. */
  const destLoc = locateNode(page.root, targetParentId)
  if (destLoc === undefined) {
    throw createHostError(
      HostErrorCode.EDIT_TARGET_NOT_FOUND,
      hostErrorText.editTargetNotFound('parent node', targetParentId)
    )
  }
  /** All currently used node ids on the page. */
  const usedIds = new Set<string>()
  collectNodeIds(page.root, usedIds)
  /** Cloned subtree with freshly allocated ids. */
  const copy = cloneJson(loc.node)
  /** Optional explicit root id requested for the clone. */
  const explicitId =
    typeof payload.newId === 'string' && payload.newId.length > 0 ? payload.newId : undefined
  reidSubtree(copy, usedIds, explicitId)
  /** Destination children array. */
  const destChildren = destLoc.node.children ?? (destLoc.node.children = [])
  /** Insertion index (defaults to immediately after original sibling when same parent). */
  const defaultIdx =
    loc.parent?.id === destLoc.node.id && loc.slot === undefined
      ? loc.index + 1
      : destChildren.length
  const insertIdx =
    typeof payload.index === 'number'
      ? Math.max(0, Math.min(destChildren.length, Math.trunc(payload.index)))
      : defaultIdx
  destChildren.splice(insertIdx, 0, copy)
  return { page, affectedIds: [copy.id] }
}

/** Reads the required `{ zh, en }` title of a fragment extract. */
function requireFragmentTitle(payload: Readonly<Record<string, unknown>>): {
  zh: string
  en: string
} {
  /** Candidate title. */
  const title = payload.title as { zh?: unknown; en?: unknown } | undefined
  if (
    title === null ||
    typeof title !== 'object' ||
    typeof title.zh !== 'string' ||
    title.zh.length === 0 ||
    typeof title.en !== 'string' ||
    title.en.length === 0
  ) {
    throw createHostError(
      HostErrorCode.EDIT_INVALID_COMMAND,
      hostErrorText.editInvalidCommand('wrap-fragment', 'extract needs a title { zh, en }')
    )
  }
  return { zh: title.zh, en: title.en }
}

/** Reads the selected node ids of an extract: `nodeIds`, or `nodeId` alone; duplicates dropped. */
function requireExtractIds(payload: Readonly<Record<string, unknown>>): Set<string> {
  /** Raw selection. */
  const raw = Array.isArray(payload.nodeIds) ? payload.nodeIds : [payload.nodeId]
  /** Selected ids. */
  const ids = new Set<string>()
  for (const id of raw) if (typeof id === 'string' && id.length > 0) ids.add(id)
  if (ids.size === 0) {
    throw createHostError(
      HostErrorCode.EDIT_INVALID_COMMAND,
      hostErrorText.editInvalidCommand('wrap-fragment', 'extract needs "nodeIds" or "nodeId"')
    )
  }
  return ids
}

/**
 * Locates the selected siblings of a multi-node extract and returns them in tree order with their
 * parent. Every id must exist, and all must be children of one parent.
 */
function locateSiblings(
  page: IMutablePage,
  ids: ReadonlySet<string>
): { parent: IMutablePageNode; nodes: IMutablePageNode[] } {
  /** Parent shared by every selected node. */
  let parent: IMutablePageNode | undefined
  for (const id of ids) {
    /** Location of one selected node. */
    const loc = locateNode(page.root, id)
    if (loc === undefined) {
      throw createHostError(
        HostErrorCode.EDIT_TARGET_NOT_FOUND,
        hostErrorText.editTargetNotFound('node', id)
      )
    }
    if (
      loc.parent === undefined ||
      loc.slot !== undefined ||
      (parent ?? loc.parent) !== loc.parent
    ) {
      throw createHostError(
        HostErrorCode.EDIT_INVALID_COMMAND,
        hostErrorText.editInvalidCommand(
          'wrap-fragment',
          'extracting several nodes needs children of one parent'
        )
      )
    }
    parent = loc.parent
  }
  /** Selected siblings in tree order. */
  const nodes: IMutablePageNode[] = []
  for (const child of parent?.children ?? []) if (ids.has(child.id)) nodes.push(child)
  return { parent: parent as IMutablePageNode, nodes }
}

/**
 * "Save as fragment": moves one node (as the root) or several siblings (under a `containerPart`
 * root, default `shadcn:stack`, in tree order) into a new titled fragment, and leaves one instance
 * node in their place with the first node's id, which passes on the slots whose placeholders moved.
 * The caller refuses an existing fragment id.
 */
function applyExtractFragment(
  page: IMutablePage,
  payload: Readonly<Record<string, unknown>>
): ITreeEditOutcome {
  /** New fragment id. */
  const fragmentId = requireString(payload, 'fragmentId', 'wrap-fragment')
  /** Localized fragment title. */
  const title = requireFragmentTitle(payload)
  /** Selected node ids. */
  const ids = requireExtractIds(payload)
  /** Instance node left where the selection was. */
  let instance: IMutablePageNode
  /** Root of the new fragment. */
  let fragmentRoot: IMutablePageNode
  if (ids.size === 1) {
    /** The one selected id. */
    const [id] = ids
    /** Location of the selected node. */
    const loc = locateNode(page.root, id)
    if (loc === undefined) {
      throw createHostError(
        HostErrorCode.EDIT_TARGET_NOT_FOUND,
        hostErrorText.editTargetNotFound('node', id)
      )
    }
    fragmentRoot = loc.node
    instance = { id, part: '', fragment: fragmentId }
    replaceAt(page, loc, instance)
  } else {
    /** Selected siblings and their parent. */
    const { parent, nodes } = locateSiblings(page, ids)
    instance = { id: nodes[0].id, part: '', fragment: fragmentId }
    fragmentRoot = {
      id: 'root',
      part:
        typeof payload.containerPart === 'string' && payload.containerPart.length > 0
          ? payload.containerPart
          : 'shadcn:stack',
      children: nodes
    }
    /** Parent children with the selection replaced by the instance. */
    const nextChildren: IMutablePageNode[] = []
    for (const child of parent.children ?? []) {
      if (child === nodes[0]) nextChildren.push(instance)
      else if (!ids.has(child.id)) nextChildren.push(child)
    }
    parent.children = nextChildren
  }
  /** Slots of the edited fragment or layout whose placeholders moved along. */
  const moved = new Set<string>()
  collectPlaceholderSlots(fragmentRoot as unknown as IPageNode, moved)
  if (moved.size > 0)
    instance.slots = Object.fromEntries(
      [...moved].map((slot) => [slot, { slot }])
    ) as unknown as IMutablePageNode['slots']
  return {
    page,
    affectedIds: [instance.id],
    createdFragment: {
      id: fragmentId,
      definition: {
        id: fragmentId,
        title,
        ...(moved.size === 0
          ? {}
          : { slots: Object.fromEntries([...moved].map((slot) => [slot, {}])) }),
        root: fragmentRoot
      }
    }
  }
}

/**
 * Wraps an existing node inside a declarative fragment reference node with a named slot, or, with
 * `mode: 'extract'`, moves the selection into a new fragment.
 */
function applyWrapFragment(
  page: IMutablePage,
  payload: Readonly<Record<string, unknown>>
): ITreeEditOutcome {
  if (payload.mode === 'extract') return applyExtractFragment(page, payload)
  /** Target node id to wrap. */
  const nodeId = requireString(payload, 'nodeId', 'wrap-fragment')
  /** Fragment id referenced by the new wrapper node. */
  const fragmentId = requireString(payload, 'fragmentId', 'wrap-fragment')
  /** Slot name receiving the wrapped node (default `'content'`). */
  const slotName =
    typeof payload.slotName === 'string' && payload.slotName.length > 0
      ? payload.slotName
      : 'content'
  /** Location of `nodeId` in the page tree. */
  const loc = locateNode(page.root, nodeId)
  if (loc === undefined) {
    throw createHostError(
      HostErrorCode.EDIT_TARGET_NOT_FOUND,
      hostErrorText.editTargetNotFound('node', nodeId)
    )
  }
  /** All existing ids so the generated wrapper id never collides. */
  const usedIds = new Set<string>()
  collectNodeIds(page.root, usedIds)
  /** Explicit or generated id for the fragment wrapper node. */
  const requestedWrapperId =
    typeof payload.wrapperId === 'string' && payload.wrapperId.length > 0
      ? payload.wrapperId
      : `${nodeId}-frag`
  const wrapperId = allocateNodeId(requestedWrapperId, usedIds)
  /** Fragment reference wrapper node replacing `loc.node`. */
  const wrapperNode: IMutablePageNode = {
    id: wrapperId,
    part: '',
    fragment: fragmentId,
    slots: { [slotName]: loc.node }
  }
  replaceAt(page, loc, wrapperNode)
  /** Optional local fragment definition when the caller requests creating a new local fragment. */
  const createFragment = payload.createFragment !== false && !fragmentId.includes(':')
  /** Wrapper container part used when synthesizing a new local fragment file. */
  const containerPart =
    typeof payload.containerPart === 'string' && payload.containerPart.length > 0
      ? payload.containerPart
      : 'shadcn:card'
  return {
    page,
    affectedIds: [wrapperId, nodeId],
    ...(createFragment
      ? {
          createdFragment: {
            id: fragmentId,
            definition: {
              id: fragmentId,
              slots: { [slotName]: { required: true } },
              root: {
                id: 'root',
                part: containerPart,
                children: [{ id: `slot-${slotName}`, part: '', slot: slotName }]
              }
            }
          }
        }
      : {})
  }
}

/** Updates one prop (`name`/`value`) or merges a `props` map on `nodeId`. */
function applySetProp(
  page: IMutablePage,
  payload: Readonly<Record<string, unknown>>
): ITreeEditOutcome {
  /** Target node id. */
  const nodeId = requireString(payload, 'nodeId', 'set-prop')
  /** Located target node. */
  const loc = locateNode(page.root, nodeId)
  if (loc === undefined) {
    throw createHostError(
      HostErrorCode.EDIT_TARGET_NOT_FOUND,
      hostErrorText.editTargetNotFound('node', nodeId)
    )
  }
  /** Prop value before the edit, recorded for a single-prop edit only. */
  const previousValue =
    typeof payload.name === 'string' && payload.name.length > 0
      ? previousOf(loc.node.props?.[payload.name])
      : undefined
  /** Mutable props dictionary on the target node. */
  const props = loc.node.props ?? (loc.node.props = {})
  if (typeof payload.name === 'string' && payload.name.length > 0) {
    if (payload.value === undefined || payload.delete === true) delete props[payload.name]
    else props[payload.name] = cloneJson(payload.value)
  } else if (
    payload.props !== null &&
    typeof payload.props === 'object' &&
    !Array.isArray(payload.props)
  ) {
    for (const [k, v] of Object.entries(payload.props as Record<string, unknown>)) {
      if (v === undefined) delete props[k]
      else props[k] = cloneJson(v)
    }
  } else {
    throw createHostError(
      HostErrorCode.EDIT_INVALID_COMMAND,
      hostErrorText.editInvalidCommand('set-prop', 'requires "name" or a "props" object')
    )
  }
  if (Object.keys(props).length === 0) delete loc.node.props
  return { page, affectedIds: [nodeId], ...(previousValue === undefined ? {} : { previousValue }) }
}

/** Sets or clears one declarative layer (`motion`/`hooks`/`boundary`/`form`/...) on `nodeId`. */
function applySetLayer(
  page: IMutablePage,
  payload: Readonly<Record<string, unknown>>
): ITreeEditOutcome {
  /** Target node id. */
  const nodeId = requireString(payload, 'nodeId', 'set-layer')
  /** Target layer name validated against `NODE_LAYER_KEYS`. */
  const layer = requireString(payload, 'layer', 'set-layer')
  if (!(layer in NODE_LAYER_KEYS)) {
    throw createHostError(
      HostErrorCode.EDIT_INVALID_COMMAND,
      hostErrorText.editInvalidCommand('set-layer', `unsupported layer "${layer}"`)
    )
  }
  /** Located target node. */
  const loc = locateNode(page.root, nodeId)
  if (loc === undefined) {
    throw createHostError(
      HostErrorCode.EDIT_TARGET_NOT_FOUND,
      hostErrorText.editTargetNotFound('node', nodeId)
    )
  }
  /** Layer value before the edit. */
  const previousValue = previousOf(loc.node[layer])
  if (payload.value === undefined || payload.value === null || payload.delete === true) {
    delete loc.node[layer]
  } else if (layer === 'className') {
    if (typeof payload.value !== 'string') {
      throw createHostError(
        HostErrorCode.EDIT_INVALID_COMMAND,
        hostErrorText.editInvalidCommand('set-layer', 'className value must be a string')
      )
    }
    /** Normalized className text; empty strings clear the layer cleanly. */
    const trimmed = payload.value.trim()
    if (trimmed.length === 0) delete loc.node[layer]
    else loc.node[layer] = trimmed
  } else if (layer === 'context' && typeof payload.value !== 'string') {
    throw createHostError(
      HostErrorCode.EDIT_INVALID_COMMAND,
      hostErrorText.editInvalidCommand('set-layer', 'context value must be a context unit id')
    )
  } else if (layer === 'stores' && Array.isArray(payload.value) && payload.value.length === 0) {
    delete loc.node[layer]
  } else if (
    (layer === 'responsive' ||
      layer === 'states' ||
      layer === 'aria' ||
      layer === 'attrs' ||
      layer === 'style') &&
    typeof payload.value === 'object' &&
    !Array.isArray(payload.value) &&
    Object.keys(payload.value as Record<string, unknown>).length === 0
  ) {
    delete loc.node[layer]
  } else {
    loc.node[layer] = cloneJson(payload.value)
  }
  return { page, affectedIds: [nodeId], previousValue }
}

/**
 * Applies a multi-select batch action (`remove`, `move`, `set-prop`, or `set-layer`) across
 * `nodeIds`. `set-layer` also takes `values` (node id → layer value) instead of `nodeIds` and one
 * `value`, so a designer change to several cells is one command. Single-value actions return the
 * replaced values in `previousValues`.
 */
function applyBatchNodes(
  page: IMutablePage,
  payload: Readonly<Record<string, unknown>>,
  catalog: ISlotCatalog | undefined
): ITreeEditOutcome {
  /** Batch sub-action name. */
  const action = requireString(payload, 'action', 'batch-nodes')
  /** Per-node layer values of a `set-layer` batch, when given. */
  const values =
    action === 'set-layer' && isPlainRecord(payload.values) ? payload.values : undefined
  /** List of selected node ids to mutate. */
  const rawIds = values === undefined ? payload.nodeIds : Object.keys(values)
  if (!Array.isArray(rawIds) || rawIds.length === 0) {
    throw createHostError(
      HostErrorCode.EDIT_INVALID_COMMAND,
      hostErrorText.editInvalidCommand('batch-nodes', 'requires a non-empty "nodeIds" array')
    )
  }
  /** Deduplicated affected ids recorded in execution order. */
  const affected: string[] = []
  /** Replaced value per node id, for undo. */
  const previousValues: Record<string, unknown> = {}
  /** Dedup set for `nodeIds`. */
  const seen = new Set<string>()
  for (const rawId of rawIds) {
    if (typeof rawId !== 'string' || rawId.length === 0 || seen.has(rawId)) continue
    seen.add(rawId)
    if (action === 'remove') {
      applyRemoveNode(page, { nodeId: rawId })
    } else if (action === 'move') {
      applyMoveNode(page, { ...payload, nodeId: rawId }, catalog)
    } else if (action === 'set-prop') {
      recordPrevious(previousValues, rawId, applySetProp(page, { ...payload, nodeId: rawId }))
    } else if (action === 'set-layer') {
      /** Single-node payload: the node's own value when `values` is given. */
      const single =
        values === undefined
          ? { ...payload, nodeId: rawId }
          : { ...payload, nodeId: rawId, value: values[rawId] }
      recordPrevious(previousValues, rawId, applySetLayer(page, single))
    } else {
      throw createHostError(
        HostErrorCode.EDIT_INVALID_COMMAND,
        hostErrorText.editInvalidCommand('batch-nodes', `unsupported batch action "${action}"`)
      )
    }
    affected.push(rawId)
  }
  return Object.keys(previousValues).length === 0
    ? { page, affectedIds: affected }
    : { page, affectedIds: affected, previousValues }
}

/** True when `value` is a plain object (not an array or null). */
function isPlainRecord(value: unknown): value is Readonly<Record<string, unknown>> {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
}

/** Copies a single-node edit's replaced value into a batch's `previousValues`. */
function recordPrevious(
  previousValues: Record<string, unknown>,
  nodeId: string,
  outcome: ITreeEditOutcome
): void {
  if (outcome.previousValue !== undefined) previousValues[nodeId] = outcome.previousValue
}

/**
 * Dispatches one pure page-tree edit command against a cloned `IPage`. `catalog` answers which
 * slots a node accepts; a `slot` edit without it is refused.
 */
export function applyPageNodeCommand(
  sourcePage: IPage,
  command: string,
  payload: Readonly<Record<string, unknown>>,
  catalog?: ISlotCatalog
): ITreeEditOutcome {
  /** Mutable working copy of the page document. */
  const page = cloneJson(sourcePage) as unknown as IMutablePage
  if (command === 'add-node') return applyAddNode(page, payload, catalog)
  if (command === 'remove-node') return applyRemoveNode(page, payload)
  if (command === 'move-node') return applyMoveNode(page, payload, catalog)
  if (command === 'copy-node') return applyCopyNode(page, payload)
  if (command === 'wrap-fragment') return applyWrapFragment(page, payload)
  if (command === 'set-prop') return applySetProp(page, payload)
  if (command === 'set-layer') return applySetLayer(page, payload)
  if (command === 'batch-nodes') return applyBatchNodes(page, payload, catalog)
  throw createHostError(
    HostErrorCode.EDIT_INVALID_COMMAND,
    hostErrorText.editInvalidCommand(command, 'unknown page node command')
  )
}
