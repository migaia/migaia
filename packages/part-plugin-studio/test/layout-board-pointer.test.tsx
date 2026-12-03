/**
 * Layout designer board drags: when the browser cancels a pointer (a touch turned into a scroll, a
 * system gesture), the drag on the region handle ends without selecting or moving the region, and a
 * later release of that pointer does nothing.
 */
import { act, createElement } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, expect, it } from 'vitest'
import { mounted, mountWindow, unmountWindow, type IWindow } from './jsdom-window.ts'
import type { ILayoutDesignerAction } from '../src/parts/layout-designer/model.ts'
import { StudioLayoutDesigner } from '../src/parts/layout-designer/index.tsx'

afterEach(unmountWindow)

/** Dispatches pointer event `type` for pointer 1 at (`x`, `y`) on `target`. */
function pointer(win: IWindow, target: Element, type: string, x = 0, y = 0): void {
  /** Mouse event standing in for a pointer event JSDOM does not construct. */
  const event = new win.MouseEvent(type, {
    bubbles: true,
    cancelable: true,
    clientX: x,
    clientY: y
  })
  Object.defineProperty(event, 'pointerId', { value: 1 })
  act(() => {
    target.dispatchEvent(event)
  })
}

it('ends a drag the browser cancels without selecting or moving the region', () => {
  const win = mountWindow()
  // JSDOM has no pointer capture; the board only needs the call to exist.
  win.HTMLElement.prototype.setPointerCapture = () => {}
  /** Actions the designer emitted, on any event. */
  const actions: ILayoutDesignerAction[] = []
  /** Records one emitted action. */
  const record = (action: ILayoutDesignerAction) => actions.push(action)
  mounted.root = createRoot(win.document.getElementById('root') as HTMLElement)
  act(() =>
    mounted.root?.render(
      createElement(StudioLayoutDesigner, {
        open: true,
        layoutId: 'shell',
        columns: 12,
        regions: [
          {
            id: 'main',
            label: '',
            kind: 'native',
            cell: { colStart: 1, colSpan: 6, rowStart: 1, rowSpan: 2 },
            primary: true,
            hasContent: false,
            axis: 'x',
            minWidth: '',
            minHeight: ''
          }
        ],
        onAction: record,
        onSelect: record
      })
    )
  )
  /** Move handle of the only region. */
  const handle = win.document.querySelector('[data-testid="region-move"]') as Element
  expect(handle).not.toBeNull()
  pointer(win, handle, 'pointerdown', 10, 10)
  pointer(win, handle, 'pointermove', 400, 300)
  pointer(win, handle, 'pointercancel')
  pointer(win, handle, 'pointerup', 400, 300)
  expect(actions).toEqual([])
})
