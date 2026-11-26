import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import {
  CanvasHighlightModel,
  StudioHighlightOverlay,
  type INodeLayoutEntry
} from '../src/runtime-entry.ts'

/** Baseline measured node rectangles inside a scrollable canvas document. */
const INITIAL_LAYOUTS: readonly INodeLayoutEntry[] = [
  { id: 'header', part: 'layout:header', rect: { left: 0, top: 0, width: 1200, height: 64 } },
  { id: 'cta-btn', part: 'shadcn:button', rect: { left: 40, top: 120, width: 140, height: 40 } },
  { id: 'footer-note', part: 'shadcn:text', rect: { left: 40, top: 1100, width: 320, height: 32 } }
]

describe('Canvas selection/hover highlight overlay, scroll tracking, and HMR layout updates', () => {
  it('highlights outline selection with label, scrolls off-screen node into view, and renders hover', () => {
    /** Highlight tracker configured with a 1280x600 viewport. */
    const model = new CanvasHighlightModel()
    model.setViewport(1280, 600)
    model.setLayouts(INITIAL_LAYOUTS)

    // Selecting an off-screen node scrolls it into view and emits `<id> · <part>` label
    const offscreen = model.select('footer-note')
    expect(offscreen.scrollIntoViewTarget).toEqual({ left: 40, top: 1100 })
    expect(offscreen.selected).toEqual({
      id: 'footer-note',
      part: 'shadcn:text',
      label: 'footer-note · shadcn:text',
      rect: { left: 0, top: 0, width: 320, height: 32 }
    })

    // Scroll back to top, select cta-btn, hover header -> both boxes render simultaneously
    model.scrollTo(0, 0)
    model.select('cta-btn', false)
    const withHover = model.hover('header')
    expect(withHover.selected?.label).toBe('cta-btn · shadcn:button')
    expect(withHover.hovered?.id).toBe('header')

    /** Rendered highlight overlay HTML showing selected box, label, and subtle hover frame. */
    const html = renderToStaticMarkup(<StudioHighlightOverlay snapshot={withHover} />)
    expect(html).toContain('data-testid="highlight-selected"')
    expect(html).toContain('data-node-id="cta-btn"')
    expect(html).toContain('data-testid="highlight-selected-label">cta-btn · shadcn:button</span>')
    expect(html).toContain('data-testid="highlight-hover"')
    expect(html).toContain('data-node-id="header"')
  })

  it('keeps highlight aligned across canvas scroll and HMR layout shifts', () => {
    /** Highlight tracker focused on `cta-btn`. */
    const model = new CanvasHighlightModel()
    model.setLayouts(INITIAL_LAYOUTS)
    model.select('cta-btn', false)

    // Scrolling the canvas by (10, 50) translates viewport-relative rect by (-10, -50)
    const afterScroll = model.scrollTo(10, 50)
    expect(afterScroll.selected?.rect).toEqual({ left: 30, top: 70, width: 140, height: 40 })

    // Prop edit triggers HMR and expands cta-btn width from 140 -> 260 and shifts top 120 -> 148
    const afterHmr = model.applyHmrLayouts([
      INITIAL_LAYOUTS[0],
      {
        id: 'cta-btn',
        part: 'shadcn:button',
        rect: { left: 40, top: 148, width: 260, height: 44 }
      },
      INITIAL_LAYOUTS[2]
    ])
    expect(afterHmr.selected?.rect).toEqual({ left: 30, top: 98, width: 260, height: 44 })

    const html = renderToStaticMarkup(<StudioHighlightOverlay snapshot={afterHmr} />)
    expect(html).toContain('width:260px')
    expect(html).toContain('height:44px')
  })
})
