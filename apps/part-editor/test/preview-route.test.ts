/**
 * The preview frame shows the page being edited: its URL is the project's preview base followed by
 * the page route, so a page made in the editor is visible in the preview at once. A route with
 * parameters cannot be opened without values and keeps the base; a self-edited studio keeps its own
 * entry.
 */
import { describe, expect, it } from 'vitest'
import { computeToolbarView } from '../metadata/derives/toolbar-view.ts'
import type { IPage, IState } from '../metadata/types.ts'

/**
 * Toolbar view of project `p` with preview base `base` (none: the default entry) while page `route`
 * is edited.
 */
function previewUrl(
  base: string | undefined,
  route: string | undefined,
  projectId = 'demo/orders'
): string {
  /** Page being edited. */
  const page = { id: 'page', route, root: { id: 'page-root', part: 'box' } } as unknown as IPage
  return computeToolbarView({
    draft: { page, past: [], future: [] },
    project: {
      projectId,
      projects: [],
      state: { previewUrl: base, units: [], pages: [] } as unknown as IState
    },
    ui: { writeStatus: { phase: 'idle' } as never, locale: 'zh' }
  }).previewUrl
}

describe('preview frame URL', () => {
  it('opens the route of the page being edited under the preview base', () => {
    expect(previewUrl('/__preview/', '/a10-orders')).toBe('/__preview/a10-orders?lang=zh')
    expect(previewUrl('/__preview', '/a10-orders')).toBe('/__preview/a10-orders?lang=zh')
    expect(previewUrl('http://127.0.0.1:5173/', '/reports/daily')).toBe(
      'http://127.0.0.1:5173/reports/daily?lang=zh'
    )
  })

  it('keeps the preview base for the root route, a route with parameters and no page', () => {
    expect(previewUrl('/__preview/', '/')).toBe('/__preview/?lang=zh')
    expect(previewUrl('/__preview/', '/orders/:id')).toBe('/__preview/?lang=zh')
    expect(previewUrl('/__preview/', undefined)).toBe('/__preview/?lang=zh')
  })

  it('keeps the studio entry when the studio edits itself', () => {
    expect(previewUrl(undefined, '/a10-orders', 'platform/studio')).toBe(
      '/editor.html?preview=1&lang=zh'
    )
  })
})
