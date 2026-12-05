/**
 * A text nested in a prop value (a column header or button label at `[index, 'label']` of
 * `columns`) lands on the draft at its path only. The rest of the prop value can be edited while
 * the text is written (the action of the same column is typed meanwhile), and the page the server
 * returned does not hold that edit yet, so copying the whole prop value would drop it.
 */
import { describe, expect, it } from 'vitest'
import { pageWithStoredText } from '../metadata/helpers/stored-text.ts'
import type { IPage } from '../metadata/types.ts'

/** Orders page whose table has `columns`. */
function pageWith(columns: unknown): IPage {
  return {
    id: 'orders',
    root: { id: 'orders-table', part: 'data-table', props: { columns } }
  } as unknown as IPage
}

/** Slot of the label text of the second column. */
const LABEL = { kind: 'prop', name: 'columns', path: [1, 'label'] } as const

describe('stored nested text', () => {
  it('copies only the text at its path and keeps the rest of the draft prop value', () => {
    /** Draft: the action was typed while the label was written. */
    const draft = pageWith([
      { field: 'id', header: 'ID' },
      { field: 'detail', format: 'custom', label: '详情', action: 'detail' }
    ])
    /** Server page after the label edit, without the action. */
    const stored = pageWith([
      { field: 'id', header: 'ID' },
      { field: 'detail', format: 'custom', label: { $t: 'orders.detail' } }
    ])
    expect(pageWithStoredText(draft, stored, 'orders-table', LABEL).root.props?.columns).toEqual([
      { field: 'id', header: 'ID' },
      { field: 'detail', format: 'custom', label: { $t: 'orders.detail' }, action: 'detail' }
    ])
  })

  it('keeps the draft when its prop value no longer reaches the path', () => {
    /** Draft whose second column was removed meanwhile. */
    const draft = pageWith([{ field: 'id', header: 'ID' }])
    /** Server page after the label edit. */
    const stored = pageWith([
      { field: 'id', header: 'ID' },
      { field: 'detail', label: { $t: 'orders.detail' } }
    ])
    expect(pageWithStoredText(draft, stored, 'orders-table', LABEL)).toBe(draft)
  })
})
