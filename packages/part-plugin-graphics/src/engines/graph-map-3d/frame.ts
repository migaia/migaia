/** Camera framing for the 3D graph map: where to look and how far back to stand. */
import type { IGraph3dLayout } from './types.ts'

/** Camera look-at point and orbit distance that frame the visible nodes. */
export type IGraph3dFrame = {
  readonly target: [number, number, number]
  readonly dist: number
}

/** Orbit distance of the default view, used when nothing is visible. */
const DEFAULT_DIST = 220

/** Closest orbit distance a frame uses, so a lone node is not filling the whole view. */
const MIN_DIST = 115

/** Farthest orbit distance of the map, for framing and for zooming out; inside the camera far plane. */
export const GRAPH3D_MAX_DIST = 1200

/** Room kept around the farthest node for its glow and label, in world units. */
const LABEL_MARGIN = 14

/**
 * Frames the visible nodes in O(V). The camera looks at `center` when it is visible, otherwise at
 * the middle of the visible nodes, and stands back far enough that a sphere around every visible
 * node (plus label room) fits the narrower half-angle of a view with vertical field `fovDeg` and
 * width over height `aspect`.
 */
export function fitGraph3dFrame(
  layout: IGraph3dLayout,
  visibleIds: ReadonlySet<string>,
  center: string | undefined,
  fovDeg: number,
  aspect: number
): IGraph3dFrame {
  if (visibleIds.size === 0) return { target: [0, 0, 0], dist: DEFAULT_DIST }
  /** Look-at point of the frame. */
  const target = frameTarget(layout, visibleIds, center)
  /** Distance from the target to the outer edge of the farthest visible node. */
  let reach = 0
  for (const node of layout.nodes) {
    if (!visibleIds.has(node.id)) continue
    /** Distance from the target to this node's centre. */
    const d = Math.hypot(node.x - target[0], node.y - target[1], node.z - target[2])
    reach = Math.max(reach, d + node.radius)
  }
  /** Half of the vertical view angle, in radians. */
  const halfV = (fovDeg / 2) * (Math.PI / 180)
  /** Half of the narrower of the vertical and horizontal view angles. */
  const half = Math.min(halfV, Math.atan(Math.tan(halfV) * Math.max(aspect, 0.01)))
  /** Distance at which a sphere of the reach plus label room fits that half-angle. */
  const fit = (reach + LABEL_MARGIN) / Math.sin(half)
  return { target, dist: Math.min(GRAPH3D_MAX_DIST, Math.max(MIN_DIST, fit)) }
}

/** Look-at point: the visible `center` node, or the mean position of the visible nodes. */
function frameTarget(
  layout: IGraph3dLayout,
  visibleIds: ReadonlySet<string>,
  center: string | undefined
): [number, number, number] {
  /** Layout index of the centre node, when there is one. */
  const index =
    center !== undefined && visibleIds.has(center) ? layout.indexById.get(center) : undefined
  if (index !== undefined) {
    /** Centre node of the frame. */
    const node = layout.nodes[index]
    return [node.x, node.y, node.z]
  }
  /** Running sum of the visible node positions. */
  const sum: [number, number, number] = [0, 0, 0]
  /** Number of visible nodes found in the layout. */
  let count = 0
  for (const node of layout.nodes) {
    if (!visibleIds.has(node.id)) continue
    sum[0] += node.x
    sum[1] += node.y
    sum[2] += node.z
    count += 1
  }
  return count === 0 ? [0, 0, 0] : [sum[0] / count, sum[1] / count, sum[2] / count]
}

/** Gap between a node's centre and the near edge of its label, in CSS pixels. */
const LABEL_GAP = 7

/** Room kept between a label and the edge of the view, in CSS pixels. */
const LABEL_EDGE = 4

/**
 * Left edge of a `textW`-wide label for a node drawn at `sx` in a `viewW`-wide view. The label sits
 * right of the node when it fits there, left of it when only that side fits, and is otherwise
 * pulled back inside the view so no part of it is cut.
 */
export function graph3dLabelLeft(sx: number, textW: number, viewW: number): number {
  /** Left edge of a label drawn right of the node. */
  const right = sx + LABEL_GAP
  if (right + textW <= viewW - LABEL_EDGE) return right
  /** Left edge of a label drawn left of the node. */
  const left = sx - LABEL_GAP - textW
  if (left >= LABEL_EDGE) return left
  return Math.max(LABEL_EDGE, viewW - LABEL_EDGE - textW)
}
