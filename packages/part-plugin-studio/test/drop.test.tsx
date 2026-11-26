import type { IPage } from '@migaia/part-host'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import {
  applyDropInsert,
  CanvasDropOverlay,
  ERROR_SOURCE,
  PartStudioErrorCode,
  resolveCanvasDrop,
  type IDropConstraint
} from '../src/runtime-entry.ts'

/** Builds a baseline toolbar page with two existing button children. */
function makeToolbarPage(): IPage {
  return {
    id: 'orders',
    path: 'pages/orders.json',
    root: {
      id: 'toolbar',
      part: 'shadcn:toolbar',
      children: [
        { id: 'btn-a', part: 'shadcn:button', props: { label: 'Create' } },
        { id: 'btn-b', part: 'shadcn:button', props: { label: 'Export' } }
      ]
    }
  }
}

describe('Canvas and outline drag-and-drop insertion', () => {
  it('computes insertion line and exact index between two toolbar children', () => {
    /** Baseline page with two buttons in a horizontal toolbar. */
    const page = makeToolbarPage()
    /** Toolbar container constraints accepting child buttons. */
    const toolbarConstraint: IDropConstraint = { container: true, layout: 'flow' }
    /** Pointer positioned directly between btn-a [0..100] and btn-b [120..220]. */
    const resolution = resolveCanvasDrop({
      targetId: 'toolbar',
      draggedPartId: 'shadcn:button',
      targetConfig: toolbarConstraint,
      pointer: { x: 110, y: 20 },
      containerRect: { left: 0, top: 0, width: 400, height: 48 },
      flowAxis: 'horizontal',
      childBoxes: [
        { id: 'btn-a', rect: { left: 0, top: 4, width: 100, height: 40 } },
        { id: 'btn-b', rect: { left: 120, top: 4, width: 100, height: 40 } }
      ]
    })

    expect(resolution.allowed).toBe(true)
    if (!resolution.allowed) return
    expect(resolution.index).toBe(1)
    expect(resolution.insertionLine).toEqual({
      orientation: 'vertical',
      position: 110,
      afterNodeId: 'btn-a',
      beforeNodeId: 'btn-b'
    })

    /** Rendered drop overlay markup showing the vertical insertion line. */
    const html = renderToStaticMarkup(<CanvasDropOverlay resolution={resolution} />)
    expect(html).toContain('data-testid="drop-insertion-line"')
    expect(html).toContain('data-orientation="vertical"')
    expect(html).toContain('data-drop-index="1"')
    expect(html).toContain('left:110px')

    /** Newly dropped button node. */
    const insertedNode = { id: 'btn-mid', part: 'shadcn:button', props: { label: 'Filter' } }
    /** Page resulting from canvas drop at the resolved index. */
    const fromCanvas = applyDropInsert(
      page,
      { parentId: resolution.parentId, index: resolution.index, node: insertedNode },
      toolbarConstraint
    )
    expect(fromCanvas.root.children?.map((c) => c.id)).toEqual(['btn-a', 'btn-mid', 'btn-b'])

    /** Page resulting from outline drop at the exact same parent and index. */
    const fromOutline = applyDropInsert(
      page,
      { parentId: 'toolbar', index: 1, node: insertedNode },
      toolbarConstraint
    )
    expect(JSON.stringify(fromOutline)).toBe(JSON.stringify(fromCanvas))
  })

  it('shows forbidden marker on disallowed parent and leaves page tree untouched', () => {
    /** Baseline page prior to rejected drop. */
    const page = makeToolbarPage()
    /** Non-container leaf part constraint. */
    const leafConstraint: IDropConstraint = { container: false }
    /** Resolution on a leaf target that rejects children. */
    const resolution = resolveCanvasDrop({
      targetId: 'btn-a',
      draggedPartId: 'shadcn:button',
      targetConfig: leafConstraint,
      pointer: { x: 40, y: 20 },
      containerRect: { left: 0, top: 0, width: 100, height: 40 }
    })

    expect(resolution.allowed).toBe(false)
    expect(resolution.forbidden).toBe(true)

    /** Rendered overlay showing forbidden indicator. */
    const html = renderToStaticMarkup(<CanvasDropOverlay resolution={resolution} />)
    expect(html).toContain('data-testid="drop-forbidden"')
    expect(html).toContain('data-drop-parent="btn-a"')

    /** Snapshot before attempting rejected insertion. */
    const beforeSnapshot = JSON.stringify(page)
    expect(() =>
      applyDropInsert(
        page,
        { parentId: 'btn-a', index: 0, node: { id: 'bad', part: 'shadcn:button' } },
        leafConstraint
      )
    ).toThrowError(
      expect.objectContaining({
        source: ERROR_SOURCE,
        code: PartStudioErrorCode.structureInvalid
      })
    )
    expect(JSON.stringify(page)).toBe(beforeSnapshot)
  })

  it('highlights named slot targets and inserts into node.slots', () => {
    /** Baseline page with a dialog container declaring header/footer slots. */
    const page = makeToolbarPage()
    /** Slot-capable target constraint. */
    const slotConstraint: IDropConstraint = { container: true, slots: ['header', 'footer'] }
    /** Resolution when hovering over the header slot. */
    const resolution = resolveCanvasDrop({
      targetId: 'toolbar',
      draggedPartId: 'shadcn:badge',
      targetConfig: slotConstraint,
      pointer: { x: 20, y: 10 },
      containerRect: { left: 0, top: 0, width: 400, height: 48 },
      hitSlot: 'header'
    })

    expect(resolution.allowed).toBe(true)
    if (!resolution.allowed) return
    expect(resolution.slotHighlight).toBe('header')
    const html = renderToStaticMarkup(<CanvasDropOverlay resolution={resolution} />)
    expect(html).toContain('data-drop-slot="header"')

    /** Updated page containing the slotted badge node. */
    const updated = applyDropInsert(
      page,
      { parentId: 'toolbar', slot: 'header', node: { id: 'hdr-badge', part: 'shadcn:badge' } },
      slotConstraint
    )
    expect(updated.root.slots?.header).toEqual({ id: 'hdr-badge', part: 'shadcn:badge' })
  })
})
