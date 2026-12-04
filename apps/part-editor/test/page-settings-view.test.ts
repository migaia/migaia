/** The page settings view projects no page for a layout tree, which has no page fields. */
import { describe, expect, it } from 'vitest'
import { computePageSettingsView } from '../metadata/derives/page-settings-view.ts'

/** Stores with the given draft page id. */
function stores(id: string) {
  return {
    draft: { page: { id, root: { id: 'r', part: 'shadcn:stack' } } },
    project: { projectId: 'p', projects: [], state: undefined },
    ui: {
      locale: 'en' as const,
      pageRouteDraft: { pageId: '', base: '', text: '' },
      pageTextDraft: { nodeId: '', name: '', zh: '', en: '', committed: false }
    }
  }
}

describe('page settings view', () => {
  it('projects an ordinary page and no page for a layout tree', () => {
    /** Views of a page and of a layout tree. */
    const [page, layout] = [stores('orders'), stores('layout:main')].map((s) =>
      computePageSettingsView(s)
    )
    expect([
      [page.hasPage, page.pageId],
      [layout.hasPage, layout.pageId, layout.readOnly]
    ]).toEqual([
      [true, 'orders'],
      [false, '', true]
    ])
  })
})
