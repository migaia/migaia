/**
 * Layout designer board drags: when the browser cancels a pointer (a touch turned into a scroll, a
 * system gesture), the drag on the region handle ends without selecting or moving the region, and a
 * later release of that pointer does nothing.
 */
import { createRequire } from 'node:module'
import { resolve } from 'node:path'
import { act, createElement } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, expect, it } from 'vitest'
import type { ILayoutDesignerAction } from '../src/parts/layout-designer/model.ts'
import { StudioLayoutDesigner } from '../src/parts/layout-designer/index.tsx'

/** Workspace require that loads JSDOM the way the layout part tests do. */
const workspaceRequire = createRequire(
  resolve(import.meta.dirname, '../../storage-plugin-browser/package.json')
)

/** DOM window type the test drives. */
type IWindow = Window & typeof globalThis

/** DOM globals the designer and its shadcn controls read, copied from the JSDOM window. */
const DOM_KEYS = [
  'document',
  'navigator',
  'Node',
  'Element',
  'HTMLElement',
  'HTMLFormElement',
  'HTMLInputElement',
  'HTMLButtonElement',
  'getComputedStyle'
] as const

/** Globals replaced while a JSDOM window is mounted, restored afterwards. */
const SAVED_KEYS = ['window', ...DOM_KEYS, 'IS_REACT_ACT_ENVIRONMENT'] as const

/** Mounted window, React root and the globals they replaced; cleared after each test. */
const mounted: { win?: IWindow; root?: Root; saved?: Record<string, unknown> } = {}

afterEach(() => {
  if (mounted.root !== undefined) act(() => mounted.root?.unmount())
  mounted.win?.close()
  for (const [key, value] of Object.entries(mounted.saved ?? {})) {
    Object.defineProperty(globalThis, key, { configurable: true, writable: true, value })
  }
  mounted.win = undefined
  mounted.root = undefined
  mounted.saved = undefined
})

/** Installs a JSDOM window on `globalThis` and returns it. */
function mountWindow(): IWindow {
  /** JSDOM constructor from the workspace dependencies. */
  const { JSDOM } = workspaceRequire('jsdom') as {
    readonly JSDOM: new (
      html: string,
      opts: { readonly url: string }
    ) => { readonly window: IWindow }
  }
  /** Window with a `#root` mount container. */
  const win = new JSDOM('<!doctype html><body><div id="root"></div></body>', {
    url: 'http://localhost/'
  }).window
  /** View of `globalThis` used to swap the DOM globals. */
  const globals = globalThis as Record<string, unknown>
  mounted.saved = Object.fromEntries(SAVED_KEYS.map((key) => [key, globals[key]]))
  for (const key of DOM_KEYS) {
    Object.defineProperty(globalThis, key, {
      configurable: true,
      writable: true,
      value: (win as unknown as Record<string, unknown>)[key]
    })
  }
  Object.assign(globalThis, { window: win, IS_REACT_ACT_ENVIRONMENT: true })
  // JSDOM has no pointer capture; the board only needs the call to exist.
  win.HTMLElement.prototype.setPointerCapture = () => {}
  mounted.win = win
  return win
}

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
