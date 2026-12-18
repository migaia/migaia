/**
 * An error about a typed value must go away once the user edits that value again: the new-store id
 * message and the add-page error both clear on the next edit of any of their fields.
 */
import { describe, expect, it } from 'vitest'
import { editedDraft } from '../metadata/helpers/add-page-draft.ts'
import { readComposed } from '../../part-console/test/composed-metadata.ts'

/** Node with `id` anywhere below `value`. */
function findNode(value: unknown, id: string): any {
  if (value === null || typeof value !== 'object') return undefined
  if ((value as { id?: string }).id === id) return value
  for (const child of Object.values(value)) {
    /** Match inside this child. */
    const hit = findNode(child, id)
    if (hit !== undefined) return hit
  }
  return undefined
}

describe('stale errors', () => {
  it('clears the new store message when the store id is edited', () => {
    /** Editor page. */
    const page = JSON.parse(readComposed(new URL('../metadata/pages/editor.json', import.meta.url)))
    expect(JSON.stringify(findNode(page, 'new-store-input').on.change.steps)).toContain(
      '{"store":"project","select":"storeMsg"}'
    )
  })

  it('clears the add-page error on a title or route edit too', () => {
    /** Draft showing an error. */
    const draft = { pageId: 'a', route: '/a', title: '', error: 'taken' } as never
    expect(editedDraft(draft, 'title' as never, 'A').error).toBe('')
    expect(editedDraft(draft, 'route' as never, '/b').error).toBe('')
  })
})
