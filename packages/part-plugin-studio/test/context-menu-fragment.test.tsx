/**
 * "Save as fragment" from the node context menu opens the same save dialog as the canvas toolbar:
 * picking the entry keeps the menu open on the dialog, and confirming emits the extract action with
 * the id slugged from the English name, then closes the menu.
 */
import { act, createElement } from 'react'
import { afterEach, expect, it } from 'vitest'
import { mounted, mountWindow, unmountWindow, type IWindow } from './jsdom-window.ts'
import { NodeContextMenu } from '../src/studio-helpers/node-context-menu.tsx'
import type { IStructureAction } from '../src/studio-helpers/types-ext.ts'

afterEach(unmountWindow)

/** Types `value` into the controlled input `input` the way React listens for it. */
function typeInto(win: IWindow, input: HTMLInputElement, value: string): void {
  /** Native value setter, so React sees the change. */
  const setter = Object.getOwnPropertyDescriptor(win.HTMLInputElement.prototype, 'value')?.set
  act(() => {
    if (setter !== undefined) Reflect.apply(setter, input, [value])
    input.dispatchEvent(new win.Event('input', { bubbles: true }))
  })
}

/** Field of the open dialog with test id `id`. */
function fieldOf(win: IWindow, id: string): HTMLInputElement {
  return win.document.querySelector(`[data-testid="${id}"]`) as HTMLInputElement
}

it('opens the save dialog from the menu and emits the extract action on confirm', async () => {
  const win = mountWindow()
  // React DOM decides at load whether text inputs fire `input`; load it once the window exists.
  const { createRoot } = await import('react-dom/client')
  /** Actions the menu emitted. */
  const actions: IStructureAction[] = []
  /** Number of close calls. */
  let closed = 0
  mounted.root = createRoot(win.document.getElementById('root') as HTMLElement)
  act(() =>
    mounted.root?.render(
      createElement(NodeContextMenu, {
        open: true,
        x: 10,
        y: 10,
        canMoveUp: true,
        canMoveDown: true,
        isRoot: false,
        readOnly: false,
        locale: 'zh',
        onAction: (action: IStructureAction) => actions.push(action),
        onClose: () => (closed += 1)
      })
    )
  )
  /** Menu entry of save as fragment. */
  const entry = win.document.querySelector('[data-action="wrap-fragment"]') as HTMLButtonElement
  act(() => entry.click())
  expect(actions).toEqual([])
  expect(closed).toBe(0)
  typeInto(win, fieldOf(win, 'fragment-name-zh'), '币种切换')
  typeInto(win, fieldOf(win, 'fragment-name-en'), 'Currency switch')
  expect(fieldOf(win, 'fragment-id').value).toBe('currency-switch')
  act(() => (fieldOf(win, 'fragment-save-confirm') as unknown as HTMLButtonElement).click())
  expect(actions).toEqual([
    {
      op: 'save-fragment',
      fragmentId: 'currency-switch',
      title: { zh: '币种切换', en: 'Currency switch' }
    }
  ])
  expect(closed).toBe(1)
})

it('keeps the wider save dialog inside the viewport near its right edge', async () => {
  const win = mountWindow()
  const { createRoot } = await import('react-dom/client')
  mounted.root = createRoot(win.document.getElementById('root') as HTMLElement)
  act(() =>
    mounted.root?.render(
      createElement(NodeContextMenu, {
        open: true,
        x: win.innerWidth - 4,
        y: 10,
        canMoveUp: true,
        canMoveDown: true,
        isRoot: false,
        readOnly: false,
        locale: 'zh',
        onClose: () => undefined
      })
    )
  )
  act(() =>
    (win.document.querySelector('[data-action="wrap-fragment"]') as HTMLButtonElement).click()
  )
  /** The open menu, now holding the dialog. */
  const menu = win.document.querySelector('[data-testid="node-context-menu"]') as HTMLElement
  /** Width of the dialog (`w-72`). */
  const dialogWidth = 288
  expect(Number.parseFloat(menu.style.left) + dialogWidth).toBeLessThanOrEqual(win.innerWidth)
})
