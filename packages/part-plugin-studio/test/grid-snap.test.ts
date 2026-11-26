import type { IPage } from '@migaia/part-host'
import { describe, expect, it } from 'vitest'
import {
  applyFreeDragToPage,
  computeSnapPosition,
  DEFAULT_GRID_SIZE,
  ERROR_SOURCE,
  PartStudioErrorCode,
  scaleCanvasCoord,
  snapToGrid,
  validateFlowSpacing
} from '../src/runtime-entry.ts'

/** Builds a page with a free-layout canvas containing two cards. */
function makeFreeLayoutPage(): IPage {
  return {
    id: 'board',
    path: 'pages/board.json',
    root: {
      id: 'canvas-free',
      part: 'layout:free',
      children: [
        { id: 'card-1', part: 'shadcn:card', style: { x: 16, y: 24, w: 120, h: 80 } },
        { id: 'card-2', part: 'shadcn:card', style: { x: 200, y: 24, w: 120, h: 80 } }
      ]
    }
  }
}

describe('Canvas grid snapping, Alt bypass, flow spacing tokens, and alignment guides', () => {
  it('snaps free-layout drags to the 8px grid and writes coordinates to style layer', () => {
    /** Baseline free-layout page. */
    const page = makeFreeLayoutPage()
    expect(DEFAULT_GRID_SIZE).toBe(8)
    expect(snapToGrid(19)).toBe(16)
    expect(snapToGrid(21)).toBe(24)

    /** Snapped placement for dragging card-1 near (43, 61) without Alt. */
    const snap = computeSnapPosition({ x: 43, y: 61, w: 120, h: 80 }, [])
    expect(snap.x).toBe(40)
    expect(snap.y).toBe(64)

    /** Updated page with snapped coordinates persisted in the node style layer. */
    const movedPage = applyFreeDragToPage(page, 'card-1', snap)
    expect(movedPage.root.children?.[0].style).toMatchObject({ x: 40, y: 64 })
  })

  it('disables grid snap when Alt key is held', () => {
    /** Baseline free-layout page. */
    const page = makeFreeLayoutPage()
    /** Free drag with Alt key held to bypass 8px quantization. */
    const snap = computeSnapPosition({ x: 43, y: 61, w: 120, h: 80 }, [], { altKey: true })
    expect(snap.x).toBe(43)
    expect(snap.y).toBe(61)
    expect(snap.guides).toEqual([])

    const movedPage = applyFreeDragToPage(page, 'card-1', snap)
    expect(movedPage.root.children?.[0].style).toMatchObject({ x: 43, y: 61 })
  })

  it('emits smart alignment guides when dragged edges align with siblings and scales zoom', () => {
    /** Sibling bounding box placed at (200, 120, 120x80). */
    const siblings = [{ left: 200, top: 120, width: 120, height: 80 }]
    /** Dragged box whose left edge (202) and top edge (121) fall within 4px of sibling. */
    const snap = computeSnapPosition({ x: 202, y: 121, w: 120, h: 80 }, siblings, {
      guideThreshold: 4
    })
    expect(snap.x).toBe(200)
    expect(snap.y).toBe(120)
    expect(snap.guides.some((g) => g.axis === 'x' && g.at === 200)).toBe(true)
    expect(snap.guides.some((g) => g.axis === 'y' && g.at === 120)).toBe(true)

    // Zoom coordinate scaling (e.g., 150px viewport delta at 1.5x zoom = 100px canvas coord)
    expect(scaleCanvasCoord(150, 0, 1.5)).toBe(100)
    expect(scaleCanvasCoord(50, 0, 0.5)).toBe(100)
  })

  it('restricts flow-layout spacing to theme spacing tokens and rejects raw pixel lengths', () => {
    expect(validateFlowSpacing('4')).toBe('4')
    expect(validateFlowSpacing('8')).toBe('8')
    expect(validateFlowSpacing('var(--space-md)')).toBe('var(--space-md)')

    expect(() => validateFlowSpacing('13px')).toThrowError(
      expect.objectContaining({
        source: ERROR_SOURCE,
        code: PartStudioErrorCode.patchRejected
      })
    )
    expect(() => validateFlowSpacing('1.25rem')).toThrowError(
      expect.objectContaining({
        source: ERROR_SOURCE,
        code: PartStudioErrorCode.patchRejected
      })
    )
  })
})
