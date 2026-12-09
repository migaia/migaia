/**
 * Every page of a project editor is served and mounted under the project's `/e` base, so reloading
 * a sub-page of the editor opens that page instead of a 404.
 */
import { describe, expect, it } from 'vitest'
import { editorBasepath, isEditorPagePath } from '../src/text.ts'

/** Project editor base used by the cases. */
const BASE = '/t/acme/w/qa/p/site/e'

describe('editor page paths', () => {
  it('serves the root, the project editor and its sub-pages', () => {
    expect(
      [
        '/',
        BASE,
        `${BASE}/`,
        `${BASE}/settings`,
        '/t/acme/w/qa',
        '/api/x',
        '/t/acme/w/qa/p/site'
      ].map(isEditorPagePath)
    ).toEqual([true, true, true, true, false, false, false])
  })

  it('mounts sub-pages under the project editor base', () => {
    expect(['/studio/settings', BASE, `${BASE}/settings`, '/'].map(editorBasepath)).toEqual([
      '/studio',
      BASE,
      BASE,
      '/'
    ])
  })
})
