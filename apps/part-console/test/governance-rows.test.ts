/**
 * Material Center rows on a workspace page:
 *
 * - An override saved in another workspace is not listed;
 * - Ship and delete act on the scope's own governance records only: not on a row inherited from the
 *   org, and not on a preset row, which is not a governance record.
 */
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { computeGovernanceView } from '../metadata/derives/governance-view.ts'
import { initialUi } from '../metadata/stores/ui.ts'
import { readComposed } from './composed-metadata.ts'

/** One page node, as far as these checks read it. */
type INode = {
  readonly id?: string
  readonly when?: unknown
  readonly children?: readonly INode[]
}

/** Depth-first search for the node with `id` below `node`. */
function findNode(node: INode, id: string): INode | undefined {
  if (node.id === id) return node
  for (const child of node.children ?? []) {
    /** Match inside this child. */
    const hit = findNode(child, id)
    if (hit !== undefined) return hit
  }
  return undefined
}

/** Governance view of workspace `shop` for an owner of tenant acme. */
function shopView() {
  return computeGovernanceView({
    session: { locale: 'en', activeTenant: 'acme', activeWorkspace: 'shop' },
    ui: { assetDomain: 'theme-preset' },
    catalog: {
      me: { tenants: [{ id: 'acme', name: 'Acme', role: 'owner' }] },
      presets: [{ id: 'starter', name: 'Starter' }],
      governance: [
        { id: 'brand', kind: 'theme', scope: 'org', name: 'Brand', version: '1.0.0' },
        {
          id: 'shop-theme',
          kind: 'theme',
          scope: 'workspace',
          workspace: 'shop',
          name: 'Shop Theme',
          version: '0.1.0'
        },
        {
          id: 'blog-theme',
          kind: 'theme',
          scope: 'workspace',
          workspace: 'blog',
          name: 'Blog Theme',
          version: '0.1.0'
        }
      ]
    }
  })
}

describe('material center rows', () => {
  it('lists only this workspace overrides and marks which rows it may ship or delete', () => {
    /** Rows by id. */
    const rows = new Map(shopView().resolvedAssets.map((row) => [row.id, row]))
    expect(rows.has('blog-theme')).toBe(false)
    expect(rows.get('shop-theme')?.canChangeOwn).toBe(true)
    expect(rows.get('brand')?.canChangeOwn).toBe(false)
    // Presets have their own page.
    expect(rows.has('starter')).toBe(false)
  })

  it('lists every kind until a group is chosen, as the filter says', () => {
    const view = computeGovernanceView({
      session: { locale: 'en', activeTenant: 'acme' },
      ui: { ...initialUi },
      catalog: {
        governance: [
          { id: 'brand', kind: 'theme', scope: 'org', name: 'Brand', version: '1.0.0' },
          { id: 'rules', kind: 'policy', scope: 'org', name: 'Rules', version: '0.1.0' }
        ]
      }
    })
    expect(view.resolvedAssets.map((row) => row.id).toSorted()).toEqual(['brand', 'rules'])
    expect(view.kindOptions.map((option) => option.id)).toContain('policy')
  })

  it('shows ship and delete only on rows the scope may change', () => {
    /** Governance page root. */
    const page = (
      JSON.parse(
        readComposed(
          join(import.meta.dirname, '..', 'metadata', 'fragments', 'governance-body.json')
        )
      ) as { readonly root: INode }
    ).root
    expect(findNode(page, 'governance-ship-btn')?.when).toEqual({ $item: 'canChangeOwn' })
    expect(findNode(page, 'governance-delete-btn')?.when).toEqual({ $item: 'canChangeOwn' })
  })
})
