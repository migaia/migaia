/**
 * Slot declarations of a saved layout follow its tree: every write of a saved layout tree (designer
 * action, undo, redo) sends the same `set-unit-config` edit, built from the tree it writes.
 */
import { describe, expect, it } from 'vitest'
import { layoutSlotsEdit } from '../metadata/helpers/layout-page.ts'
import type { IPage } from '../metadata/types.ts'

/** Layout tree page with a primary region and one side region. */
function treePage(id: string): IPage {
  return {
    id,
    root: {
      id: 'grid',
      part: 'layout:grid',
      children: [
        { id: 'main', part: 'layout:card-region', children: [{ slot: 'content' }] },
        { id: 'side', part: 'layout:card-region', children: [{ slot: 'side' }] }
      ]
    }
  } as unknown as IPage
}

describe('layout slot declarations', () => {
  it('declares the slots a saved layout tree holds', () => {
    expect(layoutSlotsEdit(treePage('layout:board'))).toEqual({
      command: 'set-unit-config',
      payload: {
        kind: 'layout',
        id: 'board',
        config: { slots: { content: { required: true }, side: {} } },
        merge: true
      }
    })
  })

  it('sends nothing for an unsaved layout or an ordinary page', () => {
    expect(layoutSlotsEdit(treePage('layout:'))).toBeUndefined()
    expect(layoutSlotsEdit(treePage('orders'))).toBeUndefined()
  })
})
