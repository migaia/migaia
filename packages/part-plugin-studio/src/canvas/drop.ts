/**
 * Studio drag-and-drop hit resolution and insertion engine (`canvas/drop.ts`): Computes canvas
 * insertion lines, slot highlights, forbidden drop markers, and applies identical tree insertions
 * for both canvas and outline drops.
 */
import type { IPage, IPageNode, IPartConfig } from '@migaia/part-host'
import { createStudioError, PartStudioErrorCode } from '../error-code.ts'
import { studioErrorText } from '../text.ts'
import { snapToGrid, type ICanvasRect } from './grid.ts'

/** Drop constraint rules declared by a target part or editor metadata. */
export type IDropConstraint = {
  readonly container?: boolean
  readonly layout?: 'flow' | 'free'
  readonly allowedChildren?: readonly string[]
  readonly disallowedChildren?: readonly string[]
  readonly slots?: readonly string[]
}

/** Child box geometry used to compute insertion index and insertion line coordinates. */
export type IChildDropBox = {
  readonly id: string
  readonly rect: ICanvasRect
}

/** Visual insertion line placed between two sibling children in a flow container. */
export type IInsertionLine = {
  readonly orientation: 'horizontal' | 'vertical'
  readonly position: number
  readonly beforeNodeId?: string
  readonly afterNodeId?: string
}

/** Computed canvas drop decision (allowed insertion, slot highlight, or forbidden indicator). */
export type IDropResolution =
  | {
      readonly allowed: true
      readonly forbidden: false
      readonly parentId: string
      readonly index: number
      readonly slot?: string
      readonly insertionLine?: IInsertionLine
      readonly slotHighlight?: string
      readonly freePosition?: { readonly x: number; readonly y: number }
    }
  | {
      readonly allowed: false
      readonly forbidden: true
      readonly parentId: string
      readonly reason: string
    }

/** Specification shared by both canvas drop and outline drop to insert a node deterministically. */
export type IDropInsertSpec = {
  readonly parentId: string
  readonly index?: number
  readonly slot?: string
  readonly node: IPageNode
}

/** Checks whether `partId` is permitted inside `target` according to container & drop constraints. */
function checkDropAllowed(
  partId: string,
  target: IDropConstraint,
  slot?: string
): { readonly ok: true } | { readonly ok: false; readonly reason: string } {
  if (slot !== undefined) {
    if (target.slots !== undefined && !target.slots.includes(slot)) {
      return { ok: false, reason: `slot "${slot}" is not declared on target` }
    }
    return { ok: true }
  }
  if (target.container !== true) {
    return { ok: false, reason: 'target part does not accept children' }
  }
  if (target.disallowedChildren !== undefined && target.disallowedChildren.includes(partId)) {
    return { ok: false, reason: `part "${partId}" is disallowed in target container` }
  }
  if (target.allowedChildren !== undefined && !target.allowedChildren.includes(partId)) {
    return { ok: false, reason: `part "${partId}" is not in target allowedChildren` }
  }
  return { ok: true }
}

/**
 * Resolves a canvas drop pointer `(x, y)` inside `targetContainerId`, returning insertion index and
 * insertion line (flow), snapped coordinates (free), slot highlight, or forbidden state.
 */
export function resolveCanvasDrop(params: {
  readonly targetId: string
  readonly draggedPartId: string
  readonly targetConfig: IPartConfig | IDropConstraint
  readonly pointer: { readonly x: number; readonly y: number }
  readonly containerRect: ICanvasRect
  readonly childBoxes?: readonly IChildDropBox[]
  readonly flowAxis?: 'horizontal' | 'vertical'
  readonly hitSlot?: string
  readonly gridSize?: number
  readonly altKey?: boolean
}): IDropResolution {
  /** Normalized drop constraint view. */
  const constraint: IDropConstraint = params.targetConfig
  /** Constraint check verdict for `(draggedPartId, targetConfig, hitSlot)`. */
  const check = checkDropAllowed(params.draggedPartId, constraint, params.hitSlot)
  if (!check.ok) {
    return {
      allowed: false,
      forbidden: true,
      parentId: params.targetId,
      reason: check.reason
    }
  }

  if (params.hitSlot !== undefined) {
    return {
      allowed: true,
      forbidden: false,
      parentId: params.targetId,
      index: 0,
      slot: params.hitSlot,
      slotHighlight: params.hitSlot
    }
  }

  if (constraint.layout === 'free') {
    /** Snapped local coordinates inside the free-layout container. */
    const x = snapToGrid(params.pointer.x - params.containerRect.left, {
      gridSize: params.gridSize,
      altKey: params.altKey
    })
    const y = snapToGrid(params.pointer.y - params.containerRect.top, {
      gridSize: params.gridSize,
      altKey: params.altKey
    })
    return {
      allowed: true,
      forbidden: false,
      parentId: params.targetId,
      index: (params.childBoxes ?? []).length,
      freePosition: { x, y }
    }
  }

  /** Ordered child bounding boxes inside the flow container. */
  const boxes = params.childBoxes ?? []
  /** Layout flow axis (`horizontal` for toolbars/rows, `vertical` for stacks). */
  const axis = params.flowAxis ?? 'horizontal'
  /** Pointer coordinate along the primary flow axis. */
  const coord = axis === 'horizontal' ? params.pointer.x : params.pointer.y
  /** Insertion index where the new child will be placed. */
  let index = boxes.length
  for (let i = 0; i < boxes.length; i += 1) {
    const r = boxes[i].rect
    /** Midpoint of sibling `i` along the flow axis. */
    const mid = axis === 'horizontal' ? r.left + r.width / 2 : r.top + r.height / 2
    if (coord < mid) {
      index = i
      break
    }
  }

  /** Visual insertion line position calculated between the adjacent siblings. */
  let position = axis === 'horizontal' ? params.containerRect.left : params.containerRect.top
  if (boxes.length > 0) {
    if (index === 0) {
      position = axis === 'horizontal' ? boxes[0].rect.left : boxes[0].rect.top
    } else if (index >= boxes.length) {
      const last = boxes[boxes.length - 1].rect
      position = axis === 'horizontal' ? last.left + last.width : last.top + last.height
    } else {
      const prev = boxes[index - 1].rect
      const next = boxes[index].rect
      const prevEnd = axis === 'horizontal' ? prev.left + prev.width : prev.top + prev.height
      const nextStart = axis === 'horizontal' ? next.left : next.top
      position = Math.round((prevEnd + nextStart) / 2)
    }
  }

  return {
    allowed: true,
    forbidden: false,
    parentId: params.targetId,
    index,
    insertionLine: {
      orientation: axis === 'horizontal' ? 'vertical' : 'horizontal',
      position,
      afterNodeId: index > 0 ? boxes[index - 1].id : undefined,
      beforeNodeId: index < boxes.length ? boxes[index].id : undefined
    }
  }
}

/** Recursively inserts `spec.node` into `spec.parentId` at `spec.index` or `spec.slot`. */
function insertIntoTree(
  node: IPageNode,
  spec: IDropInsertSpec
): { readonly node: IPageNode; readonly inserted: boolean } {
  if (node.id === spec.parentId) {
    if (spec.slot !== undefined) {
      return {
        node: {
          ...node,
          slots: { ...node.slots, [spec.slot]: spec.node }
        },
        inserted: true
      }
    }
    /** Existing children list copied for immutable insertion. */
    const existing = [...(node.children ?? [])]
    /** Clamped insertion index within `[0, existing.length]`. */
    const idx =
      spec.index === undefined
        ? existing.length
        : Math.max(0, Math.min(existing.length, spec.index))
    existing.splice(idx, 0, spec.node)
    return { node: { ...node, children: existing }, inserted: true }
  }
  if (!node.children || node.children.length === 0) return { node, inserted: false }
  let inserted = false
  const nextChildren: IPageNode[] = []
  for (const child of node.children) {
    const res = insertIntoTree(child, spec)
    if (res.inserted) inserted = true
    nextChildren.push(res.node)
  }
  return inserted
    ? { node: { ...node, children: nextChildren }, inserted: true }
    : { node, inserted: false }
}

/**
 * Applies a validated drop insertion to `page` immutably. Shared by both canvas and outline drops
 * so both paths yield identical metadata trees.
 */
export function applyDropInsert(
  page: IPage,
  spec: IDropInsertSpec,
  targetConstraint?: IDropConstraint
): IPage {
  if (targetConstraint !== undefined) {
    const check = checkDropAllowed(spec.node.part, targetConstraint, spec.slot)
    if (!check.ok) {
      throw createStudioError(
        PartStudioErrorCode.structureInvalid,
        studioErrorText.structureInvalid(check.reason),
        undefined,
        { parentId: spec.parentId, part: spec.node.part }
      )
    }
  }
  /** Result of inserting `spec.node` into `page.root`. */
  const res = insertIntoTree(page.root, spec)
  if (!res.inserted) {
    throw createStudioError(
      PartStudioErrorCode.addressUnknown,
      studioErrorText.addressUnknown(spec.parentId),
      undefined,
      { parentId: spec.parentId }
    )
  }
  return { ...page, root: res.node }
}
