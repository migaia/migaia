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

/** Vertical field of the map camera in degrees; framing, labels and clicks all use it. */
export const GRAPH3D_FOV_DEG = 45

/** Farthest orbit distance of the map, for framing and for zooming out; inside the camera far plane. */
export const GRAPH3D_MAX_DIST = 1200

/** Room kept around the farthest node for its glow and label, in world units. */
const LABEL_MARGIN = 6

/** Axes of a camera at the orbit angles `yaw` and `pitch`: to its right, up, and back toward it. */
type ICameraAxes = {
  readonly right: readonly [number, number, number]
  readonly up: readonly [number, number, number]
  readonly back: readonly [number, number, number]
}

/** Camera axes at the given orbit angles, in radians. */
export function cameraAxes(yaw: number, pitch: number): ICameraAxes {
  /** Sines and cosines of the orbit angles. */
  const [sinY, cosY, sinP, cosP] = [Math.sin(yaw), Math.cos(yaw), Math.sin(pitch), Math.cos(pitch)]
  return {
    right: [cosY, 0, -sinY],
    up: [-sinY * sinP, cosP, -cosY * sinP],
    back: [sinY * cosP, sinP, cosY * cosP]
  }
}

/** Length of `(x, y, z)` along the unit vector `axis`. */
export function along(
  axis: readonly [number, number, number],
  x: number,
  y: number,
  z: number
): number {
  return axis[0] * x + axis[1] * y + axis[2] * z
}

/**
 * Frames the visible nodes in O(V). The camera looks at `center` when it is visible, otherwise at
 * the middle of the visible nodes, and stands just far enough back that every visible node (plus
 * label room) falls inside a view with vertical field `fovDeg` and width over height `aspect`, as
 * seen from the orbit angles `yaw` and `pitch`.
 */
export function fitGraph3dFrame(
  layout: IGraph3dLayout,
  visibleIds: ReadonlySet<string>,
  center: string | undefined,
  fovDeg: number,
  aspect: number,
  yaw = 0,
  pitch = 0
): IGraph3dFrame {
  if (visibleIds.size === 0) return { target: [0, 0, 0], dist: DEFAULT_DIST }
  /** Camera axes of the view. */
  const axes = cameraAxes(yaw, pitch)
  /** Look-at point of the frame. */
  const target = frameTarget(layout, visibleIds, center, axes)
  /** Half of the view height at distance 1. */
  const tanV = Math.tan((fovDeg / 2) * (Math.PI / 180))
  /** Half of the view width at distance 1. */
  const tanH = tanV * Math.max(aspect, 0.01)
  /** Smallest camera distance that keeps every node so far inside the view. */
  let fit = MIN_DIST
  for (const node of layout.nodes) {
    if (!visibleIds.has(node.id)) continue
    /** Offset of the node from the target. */
    const [dx, dy, dz] = [node.x - target[0], node.y - target[1], node.z - target[2]]
    /** Offset toward the camera; nearer nodes need the camera farther back. */
    const near = along(axes.back, dx, dy, dz)
    /** Room the node needs around its centre. */
    const room = node.radius + LABEL_MARGIN
    fit = Math.max(
      fit,
      near + (Math.abs(along(axes.right, dx, dy, dz)) + room) / tanH,
      near + (Math.abs(along(axes.up, dx, dy, dz)) + room) / tanV
    )
  }
  return { target, dist: Math.min(GRAPH3D_MAX_DIST, fit) }
}

/**
 * Look-at point: the visible `center` node, or the middle of the visible nodes as the camera sees
 * them, so they sit in the middle of the view.
 */
function frameTarget(
  layout: IGraph3dLayout,
  visibleIds: ReadonlySet<string>,
  center: string | undefined,
  axes: ICameraAxes
): [number, number, number] {
  /** Layout index of the centre node, when there is one. */
  const index =
    center !== undefined && visibleIds.has(center) ? layout.indexById.get(center) : undefined
  if (index !== undefined) {
    /** Centre node of the frame. */
    const node = layout.nodes[index]
    return [node.x, node.y, node.z]
  }
  /** Lowest and highest offset of the visible nodes to the right, up and toward the camera. */
  const low = [Infinity, Infinity, Infinity]
  const high = [-Infinity, -Infinity, -Infinity]
  for (const node of layout.nodes) {
    if (!visibleIds.has(node.id)) continue
    const offsets = [
      along(axes.right, node.x, node.y, node.z),
      along(axes.up, node.x, node.y, node.z),
      along(axes.back, node.x, node.y, node.z)
    ]
    // Three axes: a fixed bound.
    for (let axis = 0; axis < 3; axis += 1) {
      low[axis] = Math.min(low[axis], offsets[axis])
      high[axis] = Math.max(high[axis], offsets[axis])
    }
  }
  if (low[0] === Infinity) return [0, 0, 0]
  /** Middle of the range on each camera axis. */
  const [r, u, b] = [(low[0] + high[0]) / 2, (low[1] + high[1]) / 2, (low[2] + high[2]) / 2]
  return [
    axes.right[0] * r + axes.up[0] * u + axes.back[0] * b,
    axes.right[1] * r + axes.up[1] * u + axes.back[1] * b,
    axes.right[2] * r + axes.up[2] * u + axes.back[2] * b
  ]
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
