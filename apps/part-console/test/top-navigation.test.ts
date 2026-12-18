/**
 * Navigation of the console shell: the pages of the open scope sit in the top bar, and the left
 * sidebar only carries a second level, so a page without one has no sidebar.
 */
import { describe, expect, it } from 'vitest'
import { computeShellNavView } from '../metadata/derives/shell-nav-view.ts'
import { buildShellCrumbs } from '../metadata/helpers/shell-crumbs.ts'
import { readComposed } from './composed-metadata.ts'

/** Metadata node read by this test. */
type INode = {
  readonly id: string
  readonly part?: string
  readonly when?: unknown
  readonly aria?: { readonly role?: string }
  readonly template?: { readonly rows?: unknown }
  readonly children?: readonly INode[]
}

/** Root node of the console shell. */
const SHELL = (
  JSON.parse(
    readComposed(new URL('../metadata/fragments/console-shell.json', import.meta.url))
  ) as { readonly root: INode }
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

/** Navigation view of the organization `acme`, role `role`, at `currentPath`. */
function navAt(currentPath: string, place: Record<string, string> = {}, role = 'owner') {
  return computeShellNavView({
    session: { locale: 'en', activeTenant: 'acme', ...place },
    ui: {},
    catalog: {
      currentPath,
      workspaces: [{ id: 'shop', title: 'Shop' }],
      projects: [{ id: 'orders', title: 'Orders', workspace: 'shop' }],
      builds: [{ id: 'b-1' }],
      members: [{ id: 'm-1' }, { id: 'm-2' }],
      me: { output: { user: { id: 'u' }, tenants: [{ id: 'acme', name: 'Acme', role }] } }
    }
  })
}

/** Address, count and current mark of every top bar page. */
function pages(view: ReturnType<typeof navAt>) {
  return view.navItems.map((item) => [item.href, item.count, item.active])
}

describe('top navigation', () => {
  it('lists the organization pages', () => {
    expect(pages(navAt('/t/acme/audit'))).toEqual([
      ['/t/acme', '', false],
      ['/t/acme/members', '2', false],
      ['/t/acme/presets', '', false],
      ['/t/acme/governance', '', false],
      ['/t/acme/audit', '', true],
      ['/t/acme/settings', '', false]
    ])
  })

  it('leaves settings out for a read-only member', () => {
    expect(navAt('/t/acme', {}, 'member').navItems.map((item) => item.href)).not.toContain(
      '/t/acme/settings'
    )
  })

  it('lists only pages of the workspace inside a workspace', () => {
    expect(pages(navAt('/t/acme/w/shop', { activeWorkspace: 'shop' }))).toEqual([
      ['/t/acme/w/shop', '1', true],
      ['/t/acme/w/shop/presets', '', false],
      ['/t/acme/w/shop/governance', '', false]
    ])
  })

  it('lists the project pages inside a project', () => {
    /** Address of the project. */
    const base = '/t/acme/w/shop/p/orders'
    expect(
      pages(navAt(`${base}/builds`, { activeWorkspace: 'shop', activeProject: 'orders' }))
    ).toEqual([
      [base, '', false],
      [`${base}/materials`, '', false],
      [`${base}/data`, '', false],
      [`${base}/assets`, '', false],
      [`${base}/builds`, '1', true],
      [`${base}/history`, '', false]
    ])
  })

  it('has no pages outside an organization', () => {
    /** View with no open organization. */
    const view = navAt('/me', { activeTenant: '' })
    expect([view.navItems, view.hasNav, view.hasSideNav]).toEqual([[], false, false])
  })

  it('shows the sidebar on the materials page only', () => {
    expect(navAt('/t/acme').hasSideNav).toBe(false)
    expect(navAt('/t/acme/presets').hasSideNav).toBe(false)
    expect(navAt('/t/acme/governance').hasSideNav).toBe(true)
    expect(navAt('/t/acme/w/shop', { activeWorkspace: 'shop' }).hasSideNav).toBe(false)
    expect(navAt('/t/acme/w/shop/governance', { activeWorkspace: 'shop' }).hasSideNav).toBe(true)
  })

  it('offers the workspace switch where the workspace ends the trail', () => {
    /** Workspace place. */
    const shop = { activeWorkspace: 'shop' }
    expect([
      navAt('/t/acme').showWorkspaceSwitch,
      navAt('/t/acme/w/shop', shop).showWorkspaceSwitch,
      navAt('/t/acme/w/shop/presets', shop).showWorkspaceSwitch,
      navAt('/t/acme/w/shop/new', shop).showWorkspaceSwitch,
      navAt('/t/acme/w/shop/p/orders', { ...shop, activeProject: 'orders' }).showWorkspaceSwitch
    ]).toEqual([false, true, true, false, false])
  })

  it('names the scope in the trail and leaves the page to the navigation', () => {
    /** Labels and current marks of the trail at `path` in workspace `workspace`. */
    const trail = (workspace: string, path: string) =>
      buildShellCrumbs('acme', 'Acme', '/t/acme', workspace, '', path, 'Shop', '', 'en').map(
        (crumb) => [crumb.label, crumb.current === true]
      )
    expect(trail('', '/t/acme')).toEqual([['Acme', true]])
    expect(trail('', '/t/acme/audit')).toEqual([['Acme', false]])
    expect(trail('shop', '/t/acme/w/shop/governance')).toEqual([
      ['Acme', false],
      ['Shop', false]
    ])
  })
})

describe('shell layout', () => {
  it('puts the top bar above the sidebar and the page', () => {
    /** Layers of the shell before its overlays. */
    const [bar, body] = SHELL.children ?? []
    expect([bar?.id, bar?.aria?.role, body?.id]).toEqual([
      'shell-topbar-wrap',
      'banner',
      'shell-body'
    ])
    expect(body?.children?.map((child) => child.id)).toEqual([
      'shell-rail-toggle',
      'shell-rail-wrap',
      'shell-main'
    ])
  })

  it('keeps the brand, the trail and the page links in the top bar', () => {
    /** Top bar. */
    const bar = findNode(SHELL, 'shell-topbar-wrap')!
    expect(['shell-brand', 'shell-crumbs', 'shell-nav'].map((id) => findNode(bar, id)?.id)).toEqual(
      ['shell-brand', 'shell-crumbs', 'shell-nav']
    )
    /** One row: scope, page links, actions. */
    expect(bar.children?.map((child) => child.id)).toEqual([
      'shell-header-left',
      'shell-nav',
      'shell-header-actions'
    ])
    expect(findNode(bar, 'shell-nav')?.aria?.role).toBe('navigation')
    expect(findNode(bar, 'shell-nav')?.template?.rows).toEqual({
      derive: 'shell-nav-view',
      select: 'navItems'
    })
  })

  it('shows the sidebar and its toggle only with a second level', () => {
    for (const id of ['shell-rail-wrap', 'shell-rail-toggle']) {
      expect(findNode(SHELL, id)?.when, id).toEqual({
        derive: 'shell-nav-view',
        select: 'hasSideNav'
      })
    }
  })
})
