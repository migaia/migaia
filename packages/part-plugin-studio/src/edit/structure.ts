/**
 * Pure Studio structural editing operations (`edit/structure.ts`): Multi-select batch deletion,
 * wrapping nodes into a reusable fragment definition, copy/move, and integrated undo/redo history.
 */
import type { IFragmentDefinition, IPage, IPageNode } from '@migaia/part-host'
import { createStudioError, PartStudioErrorCode } from '../error-code.ts'
import { EditHistory } from '../history.ts'
import { studioErrorText } from '../text.ts'

/** Result returned by `wrapNodeInFragment`. */
export type IWrapFragmentResult = {
  readonly page: IPage
  readonly fragment: IFragmentDefinition
  readonly referenceNodeId: string
}

/** Collects every node id in `root` into a `Set` in O(N). */
function collectNodeIds(root: IPageNode, out: Set<string>): void {
  out.add(root.id)
  for (const child of root.children ?? []) collectNodeIds(child, out)
}

/** Recursively removes all node ids in `targets` (never removing the page root) in O(N). */
function filterOutNodes(
  node: IPageNode,
  targets: ReadonlySet<string>,
  removed: string[]
): IPageNode {
  if (!node.children || node.children.length === 0) return node
  /** Retained children after removing targets. */
  const kept: IPageNode[] = []
  for (const child of node.children) {
    if (targets.has(child.id)) {
      removed.push(child.id)
      continue
    }
    kept.push(filterOutNodes(child, targets, removed))
  }
  return { ...node, children: kept }
}

/**
 * Deletes multiple selected nodes from `page` in a single O(N) pass, rejecting attempts to delete
 * the page root.
 */
export function batchDeleteNodes(
  page: IPage,
  nodeIds: readonly string[]
): { readonly page: IPage; readonly removedIds: readonly string[] } {
  if (nodeIds.includes(page.root.id)) {
    throw createStudioError(
      PartStudioErrorCode.structureInvalid,
      studioErrorText.structureInvalid('cannot delete the page root node')
    )
  }
  /** Target node ids to remove. */
  const targets = new Set(nodeIds)
  /** Actually removed node ids. */
  const removed: string[] = []
  /** Updated root tree after filtering out target ids. */
  const nextRoot = filterOutNodes(page.root, targets, removed)
  if (removed.length === 0) {
    throw createStudioError(
      PartStudioErrorCode.addressUnknown,
      studioErrorText.addressUnknown(nodeIds[0] ?? '')
    )
  }
  return { page: { ...page, root: nextRoot }, removedIds: removed }
}

/** Recursively replaces `targetId` with a fragment invocation node, returning the extracted subtree. */
function replaceWithFragmentRef(
  node: IPageNode,
  targetId: string,
  fragmentId: string,
  refNodeId: string
): { readonly node: IPageNode; readonly extracted?: IPageNode } {
  if (!node.children || node.children.length === 0) return { node }
  let extracted: IPageNode | undefined
  const nextChildren: IPageNode[] = []
  for (const child of node.children) {
    if (child.id === targetId) {
      extracted = child
      nextChildren.push({ id: refNodeId, part: '', fragment: fragmentId })
      continue
    }
    const res = replaceWithFragmentRef(child, targetId, fragmentId, refNodeId)
    if (res.extracted !== undefined) extracted = res.extracted
    nextChildren.push(res.node)
  }
  return extracted === undefined
    ? { node }
    : { node: { ...node, children: nextChildren }, extracted }
}

/**
 * Wraps `targetId` (or a group of adjacent sibling `targetIds`) into a reusable
 * `IFragmentDefinition` and replaces the target with a fragment reference node in `page`.
 */
export function wrapNodeInFragment(
  page: IPage,
  targetId: string,
  fragmentId: string
): IWrapFragmentResult {
  if (targetId === page.root.id) {
    throw createStudioError(
      PartStudioErrorCode.structureInvalid,
      studioErrorText.structureInvalid('cannot wrap the page root node in a fragment')
    )
  }
  /** Existing ids used to allocate a collision-free reference node id. */
  const taken = new Set<string>()
  collectNodeIds(page.root, taken)
  /** Newly created fragment reference node id. */
  let referenceNodeId = `${fragmentId}-ref`
  for (let suffix = 1; taken.has(referenceNodeId); suffix += 1) {
    referenceNodeId = `${fragmentId}-ref-${suffix}`
  }

  /** Replacement outcome containing both updated root and extracted subtree. */
  const res = replaceWithFragmentRef(page.root, targetId, fragmentId, referenceNodeId)
  if (res.extracted === undefined) {
    throw createStudioError(
      PartStudioErrorCode.addressUnknown,
      studioErrorText.addressUnknown(targetId),
      undefined,
      { nodeId: targetId }
    )
  }
  /** Generated fragment definition wrapping the extracted subtree. */
  const fragment: IFragmentDefinition = {
    id: fragmentId,
    root: structuredClone(res.extracted)
  }
  return {
    page: { ...page, root: res.node },
    fragment,
    referenceNodeId
  }
}

/** Stateful document editor combining structural edits with O(1) `EditHistory` undo/redo. */
export class StudioDocumentController {
  /** Current authoritative page document. */
  #page: IPage
  /** Ring-buffered undo/redo edit history. */
  readonly #history: EditHistory<IPage>

  /** Initializes a document controller starting from `initialPage`. */
  constructor(initialPage: IPage, capacity = 100) {
    this.#page = structuredClone(initialPage)
    this.#history = new EditHistory<IPage>(capacity)
  }

  /** Returns the current page snapshot. */
  getPage(): IPage {
    return this.#page
  }

  /** Commits a transformed page onto the undo stack and returns the committed snapshot. */
  commit(nextPage: IPage): IPage {
    /** Snapshot saved before applying `nextPage`. */
    const before = this.#page
    this.#page = structuredClone(nextPage)
    this.#history.push({ blueprintId: this.#page.id, before, after: this.#page })
    return this.#page
  }

  /** Undoes the last committed edit, returning the restored page (or `undefined` when empty). */
  undo(): IPage | undefined {
    /** Reverted step from history. */
    const step = this.#history.undo()
    if (step === undefined) return undefined
    this.#page = step.before
    return this.#page
  }

  /** Re-applies the last undone edit, returning the restored page (or `undefined` when empty). */
  redo(): IPage | undefined {
    /** Re-applied step from history. */
    const step = this.#history.redo()
    if (step === undefined) return undefined
    this.#page = step.after
    return this.#page
  }
}
