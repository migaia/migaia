/**
 * The wizard's manifest preview must name the package exactly as the service will write it: an
 * empty package scope falls back to the workspace the project is created in, never to the
 * organization id. The scope field's placeholder says which scope an empty field will use.
 */
import { describe, expect, it } from 'vitest'
import { computeNewProjectDraft } from '../metadata/derives/new-project-draft.ts'

/** Stores of a Chinese session in organization `nyaqehswblznxwo9xhi3`, on workspace `storefront`. */
const STORES = {
  session: { activeTenant: 'nyaqehswblznxwo9xhi3', locale: 'zh' },
  ui: {},
  catalog: { currentPath: '/t/nyaqehswblznxwo9xhi3/w/storefront' }
}

/** Package name in the previewed manifest, which precedes the entry styles. */
function packageName(params: Record<string, unknown>): string | undefined {
  return /"name": "([^"]+)"/.exec(
    computeNewProjectDraft(STORES, params).derivedManifestPreview
  )?.[1]
}

describe('new project draft', () => {
  it('falls back to the open workspace when the scope is empty', () => {
    expect(packageName({ id: 'orders', scope: '' })).toBe('@storefront/orders')
  })

  it('keeps a typed scope without its leading @', () => {
    expect(packageName({ id: 'orders', scope: '@acme' })).toBe('@acme/orders')
  })

  it('tells in the placeholder which scope an empty field uses', () => {
    expect(computeNewProjectDraft(STORES, {}).scopePlaceholder).toBe('默认：storefront')
  })
})
