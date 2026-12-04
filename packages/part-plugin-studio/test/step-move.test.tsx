/**
 * Reordering steps by drag sends a move (the list path, from, to), not a rewritten chain. The chain
 * a row holds can be older than the page: a step text committed just before the drag is still on
 * its way back from the server, and writing the row's chain would drop it. The move is applied to
 * the page as it is when the write runs.
 */
import { describe, expect, it } from 'vitest'
import { applyNodePatch, type IPage } from '../src/runtime-entry.ts'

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

describe('step move', () => {
  it('moves a step of a nested list and keeps what the page holds', () => {
    /** Message reference the server wrote after the row last rendered. */
    const title = { $t: 'orders.go.on.press.title' }
    const page = pageWith({
      steps: [{ all: [{ effect: 'a' }, { dialog: 'ask', title }] }]
    })
    const next = applyNodePatch(page, 'go', {
      op: 'event-step-move',
      event: 'press',
      path: ['steps', 0, 'all'],
      from: 1,
      to: 0
    })
    expect(next?.root.children?.[0]?.on?.press).toEqual({
      steps: [{ all: [{ dialog: 'ask', title }, { effect: 'a' }] }]
    })
    expect(page.root.children?.[0]?.on?.press).toEqual({
      steps: [{ all: [{ effect: 'a' }, { dialog: 'ask', title }] }]
    })
  })
})
