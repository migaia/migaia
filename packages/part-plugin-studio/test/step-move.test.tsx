/**
 * Reordering steps by drag sends a move (the list path, from, to), not a rewritten chain. The chain
 * a row holds can be older than the page: a step text committed just before the drag is still on
 * its way back from the server, and writing the row's chain would drop it. The move is applied to
 * the page as it is when the write runs.
 */
import { act, createElement } from 'react'
import { afterEach, describe, expect, it } from 'vitest'
import { mounted, mountWindow, unmountWindow } from './jsdom-window.ts'
import { StudioEventChainRow } from '../src/parts/event-chain-row/index.tsx'
import { applyNodePatch, type INodePatch, type IPage } from '../src/runtime-entry.ts'
import { STEP_DRAG_TYPE } from '../src/parts/event-step-row/step-context.ts'
import { stepListKey } from '../src/studio-helpers/step-forms.ts'

afterEach(unmountWindow)

/** Page whose `go` button handles `press` with `chain`. */
function pageWith(chain: unknown): IPage {
  return {
    id: 'orders',
    root: {
      id: 'root',
      part: 'shadcn:stack',
      children: [{ id: 'go', part: 'shadcn:button', on: { press: chain } }]
    }
  } as unknown as IPage
}

/** Drop event carrying the drag data of step `index` of list `listKey`. */
function dropEvent(win: Window, listKey: string, index: number): Event {
  /** Bubbling drop event; JSDOM has no `DragEvent`, so the transfer is attached by hand. */
  const event = new win.Event('drop', { bubbles: true, cancelable: true })
  Object.defineProperty(event, 'dataTransfer', {
    value: {
      types: [STEP_DRAG_TYPE],
      getData: (type: string) => (type === STEP_DRAG_TYPE ? `${listKey}|${index}` : '')
    }
  })
  return event
}

describe('step move', () => {
  it('sends a move of the dropped step instead of the whole chain', async () => {
    const win = mountWindow()
    const { createRoot } = await import('react-dom/client')
    /** Patches the chain row emitted. */
    const patches: INodePatch[] = []
    mounted.root = createRoot(win.document.getElementById('root') as HTMLElement)
    act(() =>
      mounted.root?.render(
        createElement(StudioEventChainRow, {
          item: {
            event: 'press',
            chain: {
              steps: [{ set: { store: 'filters', select: 'status' } }, { dialog: 'confirm' }]
            }
          },
          locale: 'zh',
          onPatch: (patch: INodePatch) => patches.push(patch)
        } as never)
      )
    )
    /** Step rows of the chain. */
    const rows = win.document.querySelectorAll('[data-testid="event-step"]')
    act(() => {
      rows[0]?.dispatchEvent(dropEvent(win, stepListKey('press', ['steps']), 1))
    })
    expect(patches).toEqual([
      { op: 'event-step-move', event: 'press', path: ['steps'], from: 1, to: 0, immediate: true }
    ])
  })

  it('moves a step of a nested list and keeps what the page holds', () => {
    /** Message reference the server wrote after the row last rendered. */
    const title = { $t: 'orders.go.on.press.title' }
    const page = pageWith({
      steps: [{ dialog: 'confirm', then: [{ effect: 'a' }, { dialog: 'ask', title }] }]
    })
    const next = applyNodePatch(page, 'go', {
      op: 'event-step-move',
      event: 'press',
      path: ['steps', 0, 'then'],
      from: 1,
      to: 0
    })
    expect(next?.root.children?.[0]?.on?.press).toEqual({
      steps: [{ dialog: 'confirm', then: [{ dialog: 'ask', title }, { effect: 'a' }] }]
    })
    expect(page.root.children?.[0]?.on?.press).toEqual({
      steps: [{ dialog: 'confirm', then: [{ effect: 'a' }, { dialog: 'ask', title }] }]
    })
  })
})
