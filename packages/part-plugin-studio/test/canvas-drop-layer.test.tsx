/**
 * A right click on the canvas pointer layer selects the node under the pointer and leaves the event
 * to the editor's context menu around the canvas: the layer neither cancels the event nor draws a
 * menu of its own. While inactive the layer is hidden, so it takes no pointer input.
 */
import { act, createElement } from 'react'
import { afterEach, expect, it } from 'vitest'
import { mounted, mountWindow, unmountWindow } from './jsdom-window.ts'
import { CanvasDropLayer } from '../src/studio-helpers/canvas-drop-layer.tsx'
import type { ICanvasOverlayApi } from '../src/studio-helpers/types.ts'

afterEach(unmountWindow)

it('selects the node under a right click and leaves the menu to the editor', async () => {
  const win = mountWindow()
  const { createRoot } = await import('react-dom/client')
  /** Selections the layer reported. */
  const selected: { id: string; scroll: boolean }[] = []
  mounted.root = createRoot(win.document.getElementById('root') as HTMLElement)
  act(() =>
    mounted.root?.render(
      createElement(CanvasDropLayer, {
        overlay: { hitTestAt: () => 'b' } as unknown as ICanvasOverlayApi,
        active: true,
        onSelect: (detail) => selected.push(detail)
      })
    )
  )
  /** Pointer layer. */
  const layer = win.document.querySelector('[data-testid="drop-overlay"]') as HTMLElement
  /** Right click on the layer. */
  const event = new win.MouseEvent('contextmenu', { bubbles: true, cancelable: true })
  act(() => {
    layer.dispatchEvent(event)
  })
  expect(selected).toEqual([{ id: 'b', scroll: false }])
  expect(event.defaultPrevented).toBe(false)
  expect(win.document.querySelector('[data-testid="node-context-menu"]')).toBeNull()
})

it('hides the layer while it is inactive', async () => {
  const win = mountWindow()
  const { createRoot } = await import('react-dom/client')
  mounted.root = createRoot(win.document.getElementById('root') as HTMLElement)
  act(() =>
    mounted.root?.render(
      createElement(CanvasDropLayer, { overlay: undefined, active: false, onSelect: undefined })
    )
  )
  expect(
    (win.document.querySelector('[data-testid="drop-overlay"]') as HTMLElement | null)?.hidden
  ).toBe(true)
})
