/**
 * Organization overview: figures in the page head, workspaces and material inheritance as card
 * tables whose figures lead to the page that manages them, and a recent-activity rail at the right
 * edge that folds down to its nodes.
 */
import { describe, expect, it, vi } from 'vitest'
import { computeHomeView } from '../metadata/derives/home-view.ts'
import { runOpenGovernanceKind } from '../metadata/effects/open-governance-kind.ts'
import { readComposed } from './composed-metadata.ts'

/** Addresses the console navigated to. */
const visited = vi.hoisted(() => [] as string[])

vi.mock('../metadata/helpers/nav.ts', async (original) => ({
  ...(await original<Record<string, unknown>>()),
  navigateTo: (path: string) => visited.push(path)
}))

/** Metadata node read by this test. */
type INode = {
  readonly id: string
  readonly part?: string
  readonly className?: string
  readonly when?: unknown
  readonly props?: Readonly<Record<string, unknown>>
  readonly aria?: Readonly<Record<string, unknown>>
  readonly bind?: Readonly<Record<string, unknown>>
  readonly data?: Readonly<Record<string, unknown>>
  readonly template?: { readonly rows?: unknown }
  readonly children?: readonly INode[]
}

/** Root node of the overview page. */
const PAGE = (
  JSON.parse(readComposed(new URL('../metadata/pages/tenants.json', import.meta.url))) as {
    readonly root: INode
  }
).root

/** Node `id` at or under `node`. */
function findNode(node: INode, id: string): INode | undefined {
  if (node.id === id) return node
  for (const child of node.children ?? []) {
    const found = findNode(child, id)
    if (found !== undefined) return found
  }
  return undefined
}

/** Node `id` of the overview page; fails when it is missing. */
function pageNode(id: string): INode {
  const node = findNode(PAGE, id)
  expect(node, id).toBeDefined()
  return node!
}

/** Overview of an organization with two workspaces and the summary row the service returns. */
function overview(workspaces: readonly Record<string, unknown>[] = WORKSPACES) {
  return computeHomeView({
    session: { locale: 'en', activeTenant: 'acme' },
    catalog: {
      workspaces,
      projects: [
        { id: 'shop', title: 'Shop', workspace: 'web' },
        { id: 'blog', title: 'Blog', workspace: 'web' }
      ],
      orgSummary: {
        matrix: [
          {
            kind: 'model',
            platformCount: 1,
            orgCount: 10,
            wsOverrideCount: 20,
            projOverrideCount: 40,
            usingProjects: 2,
            syncedProjects: 1
          }
        ]
      }
    },
    forms: {}
  })
}

/** Workspaces of the test organization. */
const WORKSPACES = [
  { id: 'web', title: 'Web' },
  { id: 'ops', title: 'Ops' }
]

/** A store over `state` recording writes in place. */
function storeOf(state: Record<string, unknown>) {
  return {
    get: () => state,
    setField: (key: string, value: unknown) => {
      state[key] = value
    }
  }
}

describe('material inheritance table', () => {
  it('shows the counts the service returns', () => {
    expect(overview().matrixRows[0]).toMatchObject({
      id: 'model',
      orgDefined: '10',
      wsOverrides: '20',
      projOverrides: '40',
      syncLabel: '1/2'
    })
  })

  it('leads each figure to the pages that manage it', () => {
    const row = overview().matrixRows[0]!
    expect([row.kindId, row.domain, row.orgHref]).toEqual([
      'model',
      'state-logic',
      '/t/acme/governance'
    ])
    expect(row.workspaceTargets.map((target) => [target.label, target.href])).toEqual([
      ['Web', '/t/acme/w/web/governance'],
      ['Ops', '/t/acme/w/ops/governance']
    ])
    expect(row.projectTargets.map((target) => [target.label, target.href])).toEqual([
      ['Shop', '/t/acme/w/web/p/shop/materials'],
      ['Blog', '/t/acme/w/web/p/blog/materials']
    ])
  })

  it('offers no way on from the row that says the summary is unavailable', () => {
    const row = computeHomeView({ session: {}, catalog: {}, forms: {} }).matrixRows[0]!
    expect([row.id, row.orgHref, row.workspaceTargets, row.projectTargets]).toEqual([
      'unavailable',
      '',
      [],
      []
    ])
  })

  it('has a named quick access icon in every figure cell', () => {
    for (const cell of ['orgDefined', 'wsOverrides', 'projOverrides', 'syncLabel']) {
      const button = pageNode(`org-matrix-${cell}-open`)
      expect([
        button.part,
        button.props?.icon,
        (button.aria ?? button.bind)?.label !== undefined
      ]).toEqual(['shadcn:button', 'open', true])
    }
  })
})

describe('quick access to materials', () => {
  it('opens the given materials page filtered to the kind', async () => {
    const ui: Record<string, unknown> = {}
    await runOpenGovernanceKind({
      detail: { value: 'model', role: 'state-logic', path: '/t/acme/w/web/governance' },
      stores: { session: storeOf({ activeTenant: 'acme', activeWorkspace: '' }), ui: storeOf(ui) }
    } as never)
    expect([ui.assetDomain, ui.assetKindFilter, visited]).toEqual([
      'state-logic',
      'model',
      ['/t/acme/w/web/governance']
    ])
  })
})

describe('workspace table', () => {
  it('lists every workspace with its project count and address', () => {
    expect(overview().workspaceRows).toEqual([
      { id: 'web', title: 'Web', projectCount: '2', canDelete: false, href: '/t/acme/w/web' },
      { id: 'ops', title: 'Ops', projectCount: '0', canDelete: false, href: '/t/acme/w/ops' }
    ])
  })

  it('is a card whose header holds the create button and whose body is a table', () => {
    const head = pageNode('tenant-workspaces-head')
    expect(head.children?.at(-1)?.id).toBe('tenant-create-ws-btn')
    expect(pageNode('tenant-workspaces-panel').className).toContain('ts-table-card')
    expect(pageNode('org-matrix-section').className).toContain('ts-table-card')
    expect(pageNode('tenant-ws-table').part).toBe('shadcn:table')
  })
})

describe('overview layout', () => {
  it('keeps the figures in the page head and drops the subtitle', () => {
    const head = pageNode('tenant-hero')
    expect(findNode(head, 'tenant-stat-strip')).toBeDefined()
    expect(findNode(PAGE, 'tenant-subtitle')).toBeUndefined()
  })

  it('does not cap the page narrower than the window', () => {
    expect(PAGE.className).not.toMatch(/max-w-\[/)
  })
})

describe('recent activity rail', () => {
  it('is the last column and names itself inside its box', () => {
    const rail = PAGE.children?.at(-1)
    expect(rail?.id).toBe('tenant-activity-panel')
    expect(findNode(rail!, 'tenant-activity-heading')).toBeDefined()
  })

  it('folds to nodes that show their event in a tooltip', async () => {
    const { runToggleActivity } = await import('../metadata/effects/toggle-activity.ts')
    const ui: Record<string, unknown> = { activityCollapsed: false }
    await runToggleActivity({ stores: { ui: storeOf(ui) } } as never)
    expect(ui.activityCollapsed).toBe(true)
    await runToggleActivity({ stores: { ui: storeOf(ui) } } as never)
    expect(ui.activityCollapsed).toBe(false)

    const nodes = pageNode('tenant-activity-nodes')
    expect(nodes.when).toEqual({ store: 'ui', select: 'activityCollapsed' })
    const dot = pageNode('tenant-activity-node-btn')
    expect([dot.part, dot.bind?.ariaLabel ?? dot.aria?.label]).toEqual([
      'shadcn:button',
      { $item: 'summary' }
    ])
    expect(pageNode('tenant-activity-node-tip').part).toBe('shadcn:tooltip-content')
  })

  it('summarizes each event in one line for its node', () => {
    const [event] = computeHomeView({
      session: { locale: 'en' },
      catalog: { audit: [{ id: 'a1', action: 'create' }] },
      forms: {}
    }).activity
    expect(event?.summary).toContain(event?.title)
    expect(event?.summary).toContain(String(event?.when))
  })
})
