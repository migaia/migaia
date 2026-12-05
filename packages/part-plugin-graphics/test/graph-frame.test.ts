/**
 * The 3D graph map frames what it shows: the camera centres on the selected node (or the middle of
 * the visible nodes) and backs off far enough that every visible node fits the view, instead of
 * keeping a fixed distance from the origin that leaves a local graph off screen or cut at the
 * edge.
 */
import { describe, expect, it } from 'vitest'
import { fitGraph3dFrame, graph3dLabelLeft } from '../src/engines/graph-map-3d/frame.ts'
import type { IGraph3dLayout, IGraph3dLayoutNode } from '../src/engines/graph-map-3d/types.ts'

/** Builds a layout node at `(x, y, z)` with a radius of 4. */
function node(id: string, x: number, y: number, z: number): IGraph3dLayoutNode {
  return { id, kind: 'page', label: id, address: id, x, y, z, radius: 4, shell: 0, degree: 1 }
}

/** Builds a layout over `nodes` with no edges. */
function layoutOf(nodes: readonly IGraph3dLayoutNode[]): IGraph3dLayout {
  return {
    nodes,
    edges: [],
    indexById: new Map(nodes.map((n, i) => [n.id, i])),
    neighbors: new Map()
  }
}

/** Vertical field of view of the map camera, in degrees. */
const FOV = 45

describe('3D graph map framing', () => {
  it('centres on the selected node and backs off until a far neighbour fits', () => {
    /** A selected node far from the origin with one neighbour 200 units away. */
    const layout = layoutOf([node('a', 300, 0, 0), node('b', 300, 200, 0), node('c', 0, 0, 0)])
    /** Camera frame for the selection's local graph (`a` and `b`). */
    const frame = fitGraph3dFrame(layout, new Set(['a', 'b']), 'a', FOV, 280 / 220)
    expect(frame.target).toEqual([300, 0, 0])
    /** Half of the narrower view angle, in radians. */
    const half = (FOV / 2) * (Math.PI / 180)
    // `b` and its radius must sit inside the narrower half-angle seen from the frame distance.
    expect(Math.asin(204 / frame.dist)).toBeLessThanOrEqual(half)
  })

  it('uses the middle of the visible nodes when nothing visible is selected', () => {
    /** Two visible nodes on either side of x = 100. */
    const layout = layoutOf([node('a', 50, 0, 0), node('b', 150, 0, 0)])
    expect(fitGraph3dFrame(layout, new Set(['a', 'b']), undefined, FOV, 1).target).toEqual([
      100, 0, 0
    ])
  })

  it('narrows the fit to the horizontal angle on a tall view', () => {
    /** A neighbour 100 units to the side of the selected node. */
    const layout = layoutOf([node('a', 0, 0, 0), node('b', 100, 0, 0)])
    /** Frames on a wide and on a tall view. */
    const wide = fitGraph3dFrame(layout, new Set(['a', 'b']), 'a', FOV, 2)
    const tall = fitGraph3dFrame(layout, new Set(['a', 'b']), 'a', FOV, 0.5)
    expect(tall.dist).toBeGreaterThan(wide.dist)
  })

  it('keeps the default view when nothing is visible', () => {
    expect(fitGraph3dFrame(layoutOf([node('a', 9, 9, 9)]), new Set(), 'a', FOV, 1)).toEqual({
      target: [0, 0, 0],
      dist: 220
    })
  })

  it('keeps a node label inside the view instead of cutting it at the right edge', () => {
    // Room on the right: the label starts just right of the node.
    expect(graph3dLabelLeft(40, 100, 280)).toBe(47)
    // No room on the right: the label ends just left of the node.
    expect(graph3dLabelLeft(200, 160, 280)).toBe(33)
    // No room on either side of a centred node: the label is pulled back inside the view.
    /** Left edge of a 160-wide label for a node in the middle of a 280-wide view. */
    const left = graph3dLabelLeft(140, 160, 280)
    expect(left).toBeGreaterThanOrEqual(4)
    expect(left + 160).toBeLessThanOrEqual(276)
  })
})
