/**
 * The wizard's manifest preview must name the package exactly as the service will write it: outside
 * a monorepo an empty package scope leaves the name unscoped (the project id alone), never the
 * workspace or organization id.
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
  it('names the package by its id alone when the scope is empty', () => {
    expect(packageName({ id: 'orders', scope: '' })).toBe('orders')
  })

  it('keeps a typed scope without its leading @', () => {
    expect(packageName({ id: 'orders', scope: '@acme' })).toBe('@acme/orders')
  })

  it('offers an example scope in the placeholder', () => {
    expect(computeNewProjectDraft(STORES, {}).scopePlaceholder).toBe('例如：acme')
  })
})
