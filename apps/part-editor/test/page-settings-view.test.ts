/** The page settings view projects no page for a layout tree, which has no page fields. */
import { describe, expect, it } from 'vitest'
import { computePageSettingsView } from '../metadata/derives/page-settings-view.ts'

describe('page settings view', () => {
  it('projects an ordinary page and no page for a layout tree', () => {
    /** Stores with the given draft page id. */
    const stores = (id: string) => ({
      draft: { page: { id, root: { id: 'r', part: 'shadcn:stack' } } },
      project: { state: undefined },
      ui: { locale: 'en' as const }
    })
    expect(computePageSettingsView(stores('orders')).page?.id).toBe('orders')
    expect(computePageSettingsView(stores('layout:main')).page).toBeUndefined()
  })
})
