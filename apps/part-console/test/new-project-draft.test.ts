/**
 * The wizard's manifest preview must name the package exactly as the service will write it: an
 * empty package scope falls back to the chosen workspace (a new workspace's identifier when the
 * wizard creates one), never to the organization id. The scope field's placeholder says which scope
 * an empty field will use.
 */
import { describe, expect, it } from 'vitest'
import { computeNewProjectDraft } from '../metadata/derives/new-project-draft.ts'

/** Stores of a Chinese session in organization `nyaqehswblznxwo9xhi3`. */
const STORES = {
  session: { activeTenant: 'nyaqehswblznxwo9xhi3', locale: 'zh' },
  ui: {}
}

/** Package name in the previewed manifest, which precedes the entry styles. */
function packageName(params: Record<string, unknown>): string | undefined {
  return /"name": "([^"]+)"/.exec(
    computeNewProjectDraft(STORES, params).derivedManifestPreview
  )?.[1]
}

describe('new project draft', () => {
  it('falls back to the chosen workspace when the scope is empty', () => {
    expect(packageName({ id: 'orders', scope: '', workspace: 'storefront' })).toBe(
      '@storefront/orders'
    )
  })

  it('falls back to the new workspace identifier when the wizard creates one', () => {
    expect(
      packageName({ id: 'orders', scope: '', workspace: '__new__', newWorkspaceId: 'lab' })
    ).toBe('@lab/orders')
  })

  it('keeps a typed scope without its leading @', () => {
    expect(packageName({ id: 'orders', scope: '@acme', workspace: 'storefront' })).toBe(
      '@acme/orders'
    )
  })

  it('tells in the placeholder which scope an empty field uses', () => {
    expect(computeNewProjectDraft(STORES, { workspace: 'storefront' }).scopePlaceholder).toBe(
      '默认：storefront'
    )
  })
})
