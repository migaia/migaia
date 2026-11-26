/**
 * Studio canvas grid, baseline, zoom coordinate conversion, smart alignment guides, and flow
 * spacing token validation (`canvas/grid.ts`).
 */
import type { IPage, IPageNode } from '@migaia/part-host'
import { createStudioError, PartStudioErrorCode } from '../error-code.ts'
import { studioErrorText } from '../text.ts'

/** Default free-layout snap grid size in pixels. */
export const DEFAULT_GRID_SIZE = 8

/** Default typography baseline step in pixels. */
export const DEFAULT_BASELINE_STEP = 24

/** Default sibling alignment guide capture threshold in pixels. */
export const DEFAULT_GUIDE_THRESHOLD = 4

/** Supported theme spacing scale tokens allowed in flow layouts (compile-time fixed set). */
export const FLOW_SPACING_TOKENS: ReadonlySet<string> = new Set([
  '0',
  '1',
  '2',
  '3',
  '4',
  '5',
  '6',
  '8',
  '10',
  '12',
  '16'
])

/** Pattern matching CSS theme spacing custom-property tokens (`var(--space-*)`). */
const SPACING_VAR_PATTERN = /^var\(--space-[a-z0-9-]+\)$/

/** Rectangular bounding box in canvas coordinate space. */
export type ICanvasRect = {
  readonly left: number
  readonly top: number
  readonly width: number
  readonly height: number
}

/** Smart alignment guide line rendered during free-layout dragging. */
export type IAlignmentGuide = {
  readonly axis: 'x' | 'y'
  readonly at: number
  readonly kind: 'edge' | 'center'
}

/** Options controlling grid snapping and sibling guide alignment. */
export type ISnapOptions = {
  readonly gridSize?: number
  readonly altKey?: boolean
  readonly guideThreshold?: number
  readonly viewport?: ICanvasRect
}

/** Result returned by `computeSnapPosition`. */
export type ISnapResult = {
  readonly x: number
  readonly y: number
  readonly w: number
  readonly h: number
  readonly guides: readonly IAlignmentGuide[]
}

/** Converts a client pointer coordinate into unscaled canvas space for zoom `0.5..2.0`. */
export function scaleCanvasCoord(clientCoord: number, origin: number, zoom = 1): number {
  /** Clamped zoom factor preventing division by zero. */
  const safeZoom = Math.min(2, Math.max(0.5, zoom))
  return (clientCoord - origin) / safeZoom
}

/** Snaps a single numeric coordinate to `gridSize` unless `altKey` temporarily disables snapping. */
export function snapToGrid(
  value: number,
  options?: { readonly gridSize?: number; readonly altKey?: boolean }
): number {
  if (options?.altKey === true) return Math.round(value)
  /** Active positive grid increment in pixels. */
  const step = Math.max(1, options?.gridSize ?? DEFAULT_GRID_SIZE)
  return Math.round(value / step) * step
}

/** Returns true when `box` intersects the visible `viewport` (or when no viewport is specified). */
function isRectVisible(box: ICanvasRect, viewport: ICanvasRect | undefined): boolean {
  if (viewport === undefined) return true
  return (
    box.left + box.width >= viewport.left &&
    box.left <= viewport.left + viewport.width &&
    box.top + box.height >= viewport.top &&
    box.top <= viewport.top + viewport.height
  )
}

/**
 * Computes snapped `(x, y, w, h)` and sibling alignment guides in O(S) over visible siblings.
 * Holding `altKey` disables both grid snap and guide snap.
 */
export function computeSnapPosition(
  raw: { readonly x: number; readonly y: number; readonly w: number; readonly h: number },
  siblings: readonly ICanvasRect[],
  options: ISnapOptions = {}
): ISnapResult {
  /** Whether snapping is temporarily suspended via Alt key. */
  const free = options.altKey === true
  /** Active grid step in pixels. */
  const gridSize = options.gridSize ?? DEFAULT_GRID_SIZE
  /** Active guide snap threshold in pixels. */
  const threshold = options.guideThreshold ?? DEFAULT_GUIDE_THRESHOLD

  /** Snapped coordinates and dimensions. */
  let x = snapToGrid(raw.x, { gridSize, altKey: free })
  let y = snapToGrid(raw.y, { gridSize, altKey: free })
  const w = snapToGrid(raw.w, { gridSize, altKey: free })
  const h = snapToGrid(raw.h, { gridSize, altKey: free })
  /** Collected alignment guides matching visible siblings. */
  const guides: IAlignmentGuide[] = []
  if (free) return { x, y, w, h, guides }

  /** Flags preventing multiple competing snaps along the same axis. */
  let snappedX = false
  let snappedY = false

  for (const sib of siblings) {
    if (!isRectVisible(sib, options.viewport)) continue
    if (!snappedX) {
      /** Fixed 3-candidate horizontal alignment pairs (`left`, `right`, `center`). */
      const xCandidates: readonly [number, number, 'edge' | 'center'][] = [
        [x, sib.left, 'edge'],
        [x + w, sib.left + sib.width, 'edge'],
        [x + w / 2, sib.left + sib.width / 2, 'center']
      ]
      for (const [edge, target, kind] of xCandidates) {
        if (Math.abs(edge - target) <= threshold) {
          x += Math.round(target - edge)
          guides.push({ axis: 'x', at: target, kind })
          snappedX = true
          break
        }
      }
    }
    if (!snappedY) {
      /** Fixed 3-candidate vertical alignment pairs (`top`, `bottom`, `middle`). */
      const yCandidates: readonly [number, number, 'edge' | 'center'][] = [
        [y, sib.top, 'edge'],
        [y + h, sib.top + sib.height, 'edge'],
        [y + h / 2, sib.top + sib.height / 2, 'center']
      ]
      for (const [edge, target, kind] of yCandidates) {
        if (Math.abs(edge - target) <= threshold) {
          y += Math.round(target - edge)
          guides.push({ axis: 'y', at: target, kind })
          snappedY = true
          break
        }
      }
    }
    if (snappedX && snappedY) break
  }

  return { x, y, w, h, guides }
}

/**
 * Validates that a flow-layout spacing value uses a theme spacing token rather than raw pixels.
 * Throws coded `STUDIO_PATCH_REJECTED` on invalid values.
 */
export function validateFlowSpacing(value: string): string {
  /** Trimmed candidate spacing token. */
  const trimmed = value.trim()
  if (FLOW_SPACING_TOKENS.has(trimmed) || SPACING_VAR_PATTERN.test(trimmed)) {
    return trimmed
  }
  throw createStudioError(
    PartStudioErrorCode.patchRejected,
    studioErrorText.flowSpacingInvalid(value),
    undefined,
    { value }
  )
}

/** Recursively replaces `nodeId`'s free-layout `style` coordinates in O(N) nodes. */
function updateNodeStylePos(
  node: IPageNode,
  nodeId: string,
  pos: { readonly x: number; readonly y: number; readonly w?: number; readonly h?: number }
): { readonly node: IPageNode; readonly found: boolean } {
  if (node.id === nodeId) {
    /** Updated style object carrying free-layout coordinates. */
    const nextStyle: Record<string, string | number> = {
      ...node.style,
      x: pos.x,
      y: pos.y,
      ...(pos.w !== undefined ? { w: pos.w } : {}),
      ...(pos.h !== undefined ? { h: pos.h } : {})
    }
    return { node: { ...node, style: nextStyle }, found: true }
  }
  if (!node.children || node.children.length === 0) return { node, found: false }
  /** Updated child array when a descendant matched. */
  let found = false
  const nextChildren: IPageNode[] = []
  for (const child of node.children) {
    const res = updateNodeStylePos(child, nodeId, pos)
    if (res.found) found = true
    nextChildren.push(res.node)
  }
  return found ? { node: { ...node, children: nextChildren }, found: true } : { node, found: false }
}

/** Writes snapped free-layout placement `(x, y, w?, h?)` into `nodeId`'s `style` layer immutably. */
export function applyFreeDragToPage(
  page: IPage,
  nodeId: string,
  pos: { readonly x: number; readonly y: number; readonly w?: number; readonly h?: number }
): IPage {
  /** Result of updating `page.root` with new style coordinates. */
  const updated = updateNodeStylePos(page.root, nodeId, pos)
  if (!updated.found) {
    throw createStudioError(
      PartStudioErrorCode.addressUnknown,
      studioErrorText.addressUnknown(nodeId),
      undefined,
      { nodeId }
    )
  }
  return { ...page, root: updated.node }
}
