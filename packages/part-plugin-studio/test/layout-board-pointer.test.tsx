/**
 * Layout board drags (`studio:layout-board`): a release snaps the dragged region to whole cells and
 * reports the selection, then every cell the grid engine changed; when the browser cancels a
 * pointer (a touch turned into a scroll, a system gesture), the drag ends without selecting or
 * moving the region, and a later release of that pointer does nothing.
 */
import { act, createElement } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, expect, it } from 'vitest'
import { mounted, mountWindow, unmountWindow, type IWindow } from './jsdom-window.ts'
import { StudioLayoutBoard } from '../src/parts/layout-board/index.tsx'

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

/**
 * Mounts a 12-column board, 1200 px wide with no gap, holding one region over the left half, and
 * returns the events it emitted, in order.
 */
function mountBoard(win: IWindow): unknown[][] {
  // JSDOM has no pointer capture or layout; the board needs the call and a measured box.
  win.HTMLElement.prototype.setPointerCapture = () => {}
  win.HTMLElement.prototype.getBoundingClientRect = () =>
    ({ left: 0, top: 0, width: 1200, height: 400, right: 1200, bottom: 400, x: 0, y: 0 }) as DOMRect
  /** Emitted events as `[name, detail]`. */
  const events: unknown[][] = []
  mounted.root = createRoot(win.document.getElementById('root') as HTMLElement)
  act(() =>
    mounted.root?.render(
      createElement(StudioLayoutBoard, {
        testId: 'layout-board',
        columns: 12,
        gapPx: 0,
        rowHeightPx: 80,
        regions: [
          {
            id: 'main',
            title: 'Region 1',
            caption: 'main',
            cell: { colStart: 1, colSpan: 6, rowStart: 1, rowSpan: 2 }
          }
        ],
        onSelect: (detail: unknown) => events.push(['select', detail]),
        onCells: (detail: unknown) => events.push(['cells', detail])
      })
    )
  )
  return events
}

it('snaps a moved region to whole cells and reports the cells it changed', () => {
  const win = mountWindow()
  /** Events of the board. */
  const events = mountBoard(win)
  /** Move handle of the only region. */
  const handle = win.document.querySelector('[data-testid="region-move"]') as Element
  pointer(win, handle, 'pointerdown', 10, 10)
  pointer(win, handle, 'pointermove', 610, 10)
  pointer(win, handle, 'pointerup', 610, 10)
  expect(events).toEqual([
    ['select', { id: 'main' }],
    [
      'cells',
      { type: 'cells', cells: { main: { colStart: 7, colSpan: 6, rowStart: 1, rowSpan: 2 } } }
    ]
  ])
})

it('ends a drag the browser cancels without selecting or moving the region', () => {
  const win = mountWindow()
  /** Events of the board. */
  const events = mountBoard(win)
  /** Move handle of the only region. */
  const handle = win.document.querySelector('[data-testid="region-move"]') as Element
  expect(handle).not.toBeNull()
  pointer(win, handle, 'pointerdown', 10, 10)
  pointer(win, handle, 'pointermove', 400, 300)
  pointer(win, handle, 'pointercancel')
  pointer(win, handle, 'pointerup', 400, 300)
  expect(events).toEqual([])
})

it('selects a region clicked on the board', () => {
  const win = mountWindow()
  /** Events of the board. */
  const events = mountBoard(win)
  act(() => {
    ;(win.document.querySelector('[data-region-id="main"]') as HTMLElement).click()
  })
  expect(events).toEqual([['select', { id: 'main' }]])
})

it('selects a region once when a handle press ends with the click the browser sends after it', () => {
  const win = mountWindow()
  /** Events of the board. */
  const events = mountBoard(win)
  /** Move handle of the only region. */
  const handle = win.document.querySelector('[data-testid="region-move"]') as HTMLElement
  pointer(win, handle, 'pointerdown', 10, 10)
  pointer(win, handle, 'pointerup', 10, 10)
  act(() => {
    handle.click()
  })
  expect(events).toEqual([['select', { id: 'main' }]])
})
