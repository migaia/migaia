/**
 * An overlay is a part the editor can preview open: it declares an `open` prop and an `openChange`
 * event, so the preview can force it open and hear it ask to close. Its trigger and content are
 * separate parts metadata composes, so a `trigger` slot neither makes nor is needed for an
 * overlay.
 */
import { describe, expect, it } from 'vitest'
import { isOverlayPart } from '../src/index.ts'

describe('overlay parts', () => {
  it('treats a part with an open prop and an openChange event as an overlay', () => {
    expect(isOverlayPart({ props: { open: 'boolean' }, events: ['openChange'] })).toBe(true)
  })

  it('needs both the open prop and the openChange event', () => {
    expect(isOverlayPart({ props: { open: 'boolean' }, events: [] })).toBe(false)
    expect(isOverlayPart({ props: { label: 'string' }, events: ['openChange'] })).toBe(false)
    expect(isOverlayPart({ props: { open: 'boolean' }, slots: ['trigger'], events: [] })).toBe(
      false
    )
    expect(isOverlayPart(undefined)).toBe(false)
  })
})
