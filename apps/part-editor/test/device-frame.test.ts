/**
 * The canvas frame renders the page at the width its device preset names, so the page's own
 * breakpoints decide its layout as on a real screen: desktop is 1280 pixels wide even when the
 * canvas is narrower (the canvas then scrolls), not the width left over by the side panels, which
 * would put a desktop page into its tablet layout.
 */
import { describe, expect, it } from 'vitest'
import { deviceFrame } from '../metadata/helpers/canvas-frame.ts'

/** Page shown in the frame. */
const PAGE = { id: 'board', route: '/board', root: { id: 'board-root', part: 'box' } } as never

describe('canvas device frame', () => {
  it('sizes each preset to the pixel width its label names', () => {
    for (const [device, px] of [
      ['desktop', 1280],
      ['tablet', 768],
      ['mobile', 390]
    ] as const) {
      /** Frame of the preset. */
      const frame = deviceFrame(device, PAGE)
      expect(frame.frameClass.split(' ')).toContain(`w-[${px}px]`)
      expect(frame.frameClass).not.toMatch(/\bw-full\b/)
      expect(frame.frameLabel).toBe(`/board · ${px}px`)
    }
  })
})
