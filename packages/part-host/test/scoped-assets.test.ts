import { describe, expect, it } from 'vitest'
import {
  ASSET_DOMAINS,
  ASSET_KIND_DOMAIN,
  AssetKind,
  listAssetKindsByDomain,
  resolveScopedAssets,
  type IScopedAssetRecord
} from '../src/index.ts'

describe('three-tier scoped asset resolution (TC-3T-01)', () => {
  it('covers all 19 asset kinds across the 4 semantic domains', () => {
    /** All declared asset kinds. */
    const allKinds = Object.keys(AssetKind)
    expect(allKinds).toHaveLength(19)
    expect(ASSET_DOMAINS).toEqual(['theme-preset', 'state-logic', 'ui-layout', 'contract-i18n'])

    /** Reconstructed total count across the 4 domains. */
    let domainTotal = 0
    for (const domain of ASSET_DOMAINS) {
      const kinds = listAssetKindsByDomain(domain)
      expect(kinds.length).toBeGreaterThan(0)
      for (const kind of kinds) {
        expect(ASSET_KIND_DOMAIN[kind]).toBe(domain)
      }
      domainTotal += kinds.length
    }
    expect(domainTotal).toBe(19)
  })

  it('inherits Org -> Workspace -> Project with override provenance and scope isolation', () => {
    /** Org-level shared assets. */
    const orgAssets: readonly IScopedAssetRecord[] = [
      {
        id: 'brand',
        kind: 'theme',
        name: 'Org Brand Theme',
        version: '1.2.0',
        digest: 'sha256:org-brand'
      },
      {
        id: 'auth-err',
        kind: 'errors',
        name: 'Auth Errors',
        version: '1.0.0',
        digest: 'sha256:org-err'
      },
      {
        id: 'shell',
        kind: 'layout',
        name: 'Org Shell',
        version: '2.0.0',
        digest: 'sha256:org-shell'
      }
    ]
    /** Workspace-level overrides and additions. */
    const wsAssets: readonly IScopedAssetRecord[] = [
      {
        id: 'brand',
        kind: 'theme',
        name: 'Commerce Theme',
        version: '1.3.0',
        digest: 'sha256:ws-brand'
      },
      { id: 'cart', kind: 'store', name: 'Cart Store', version: '1.0.0', digest: 'sha256:ws-cart' }
    ]
    /** Project-level overrides and local assets. */
    const projAssets: readonly IScopedAssetRecord[] = [
      {
        id: 'shell',
        kind: 'layout',
        name: 'Orders Shell',
        version: '2.1.0',
        digest: 'sha256:proj-shell'
      },
      {
        id: 'checkout',
        kind: 'page',
        name: 'Checkout Page',
        version: '0.1.0',
        digest: 'sha256:proj-page'
      }
    ]

    /** Org view must not leak workspace or project assets. */
    const orgView = resolveScopedAssets({
      targetScope: 'org',
      org: orgAssets,
      workspace: wsAssets,
      project: projAssets
    })
    expect(orgView.map((a) => `${a.kind}:${a.id}@${a.definedAt}`)).toEqual([
      'theme:brand@org',
      'errors:auth-err@org',
      'layout:shell@org'
    ])

    /** Workspace view inherits org, applies workspace override, and excludes project assets. */
    const wsView = resolveScopedAssets({
      targetScope: 'workspace',
      org: orgAssets,
      workspace: wsAssets,
      project: projAssets
    })
    const wsBrand = wsView.find((a) => a.kind === 'theme' && a.id === 'brand')
    expect(wsBrand?.definedAt).toBe('workspace')
    expect(wsBrand?.overriddenFrom).toBe('org')
    expect(wsBrand?.effectiveScope).toBe('workspace')
    expect(wsView.some((a) => a.id === 'checkout')).toBe(false)

    /** Project view inherits Org -> Workspace -> Project and surfaces version locks & upgrades. */
    const projView = resolveScopedAssets({
      targetScope: 'project',
      org: orgAssets,
      workspace: wsAssets,
      project: projAssets,
      locks: {
        'theme:brand': { version: '1.2.0', digest: 'sha256:old-brand' },
        'errors:auth-err': { version: '1.0.0', digest: 'sha256:org-err' }
      }
    })
    const projBrand = projView.find((a) => a.kind === 'theme' && a.id === 'brand')
    expect(projBrand?.definedAt).toBe('workspace')
    expect(projBrand?.lockedVersion).toBe('1.2.0')
    expect(projBrand?.upgradeAvailable).toBe('1.3.0')

    const projErr = projView.find((a) => a.kind === 'errors' && a.id === 'auth-err')
    expect(projErr?.lockedVersion).toBe('1.0.0')
    expect(projErr?.upgradeAvailable).toBeUndefined()

    const projShell = projView.find((a) => a.kind === 'layout' && a.id === 'shell')
    expect(projShell?.definedAt).toBe('project')
    expect(projShell?.overriddenFrom).toBe('org')
  })
})
