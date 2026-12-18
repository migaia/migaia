/** Reactive derivation for the top bar navigation, the breadcrumb and the materials sidebar. */
import { defineDerive, normalizeUiLocale } from '@migaia/part-host'
import { CONSOLE_DEFAULT_LOCALE } from '../helpers/preferences.ts'
import type { ITianshuTenantMenuItem } from '@migaia/part-plugin-shadcn'
import { navigateTo } from '../helpers/nav.ts'
import { buildScopeNav, shownMaterialsPath } from '../helpers/scope-nav.ts'
import { buildShellCrumbs } from '../helpers/shell-crumbs.ts'
import { buildDomainNavItems } from '../helpers/shell-nav-helpers.ts'
import { kindPagePath } from '../helpers/scope-paths.ts'
import { parseMe, resolveTenantLabel } from '../helpers/shell-parse.ts'
import { tConsole } from '../messages/console.ts'

/** Computes the open scope's pages, its trail, the workspace and tenant rows, and the sidebar. */
export function computeShellNavView(stores: {
  readonly session: Record<string, unknown>
  readonly ui: Record<string, unknown>
  readonly catalog: Record<string, unknown>
}) {
  const { session: s, ui: u, catalog: c } = stores
  const locale = normalizeUiLocale(s.locale, CONSOLE_DEFAULT_LOCALE)
  const tenant = String(s.activeTenant ?? '')
  const workspace = String(s.activeWorkspace ?? '')
  const project = String(s.activeProject ?? '')
  const currentPath = String(c.currentPath ?? '/')
  const me = parseMe(c.me)
  const userName = String(
    s.displayName || me.userDisplayName || s.email || me.userEmail || tConsole(locale, 'user.menu')
  )
  const matched = me.tenants.find((t) => t.id === tenant)
  const tenantName = resolveTenantLabel(matched, tenant, userName, locale)
  const currentRole = matched?.role ?? 'member'
  const isReadOnlyDemo = matched?.name === 'Demo' || tenant === 'demo' || currentRole === 'member'

  const rawWs = Array.isArray(c.workspaces)
    ? (c.workspaces as readonly Record<string, unknown>[])
    : []
  const rawProj = Array.isArray(c.projects)
    ? (c.projects as readonly Record<string, unknown>[])
    : []
  const wsList = rawWs
    .filter((w) => typeof w.id === 'string' && w.id !== '')
    .map((w) => ({
      id: String(w.id),
      title: typeof w.title === 'string' && w.title.trim() !== '' ? w.title.trim() : String(w.id)
    }))
  const projList = rawProj
    .filter((p) => typeof p.id === 'string' && p.id !== '')
    .map((p) => ({
      id: String(p.id),
      title: typeof p.title === 'string' && p.title.trim() !== '' ? p.title.trim() : String(p.id),
      workspace: typeof p.workspace === 'string' ? p.workspace : undefined
    }))

  const tPrefix = tenant !== '' ? `/t/${encodeURIComponent(tenant)}` : ''
  const wsTitle = wsList.find((w) => w.id === workspace)?.title ?? workspace
  const projTitle = projList.find((p) => p.id === project)?.title ?? project
  const workspaceMenuItems = wsList.map((ws) => ({
    id: ws.id,
    name: ws.title,
    href: `${tPrefix}/w/${encodeURIComponent(ws.id)}`,
    active: ws.id === workspace
  }))

  const tenantMenuItems: readonly ITianshuTenantMenuItem[] = me.tenants.map((t) => {
    const isDemo = t.name === 'Demo' || t.id === 'demo' || t.role === 'viewer'
    const href = `/t/${encodeURIComponent(t.id)}`
    const name = resolveTenantLabel(t, t.id, userName, locale)
    const tag = isDemo ? tConsole(locale, 'tenant.readOnlyTag') : undefined
    return {
      id: t.id,
      name,
      href,
      active: t.id === tenant,
      readOnly: isDemo,
      readOnlyLabel: tag,
      menuLabel: tag ? `${name} (${tag})` : name,
      onSelect: () => navigateTo(href)
    }
  })

  /** Open scope. */
  const place = { tenant, workspace, project, currentPath }
  const navItems = buildScopeNav({
    ...place,
    readOnly: isReadOnlyDemo,
    locale,
    projectCount: projList.filter((p) => !p.workspace || p.workspace === workspace).length,
    memberCount: Array.isArray(c.members) ? c.members.length : 0,
    buildCount: Array.isArray(c.builds) ? c.builds.length : 0
  })
  /** Materials page, when it is the page shown. */
  const materialsPath = shownMaterialsPath(place)
  const domainNavItems = buildDomainNavItems(
    {
      governanceHref: materialsPath,
      presetsHref: kindPagePath(tenant, workspace, 'preset'),
      onGovernance: materialsPath !== '',
      domain: String(u.assetDomain ?? ''),
      kind: String(u.assetKindFilter ?? '')
    },
    String(u.expandedRailDomain ?? ''),
    locale
  )
  const crumbs = buildShellCrumbs(
    tenant,
    tenantName,
    tPrefix,
    workspace,
    project,
    currentPath,
    wsTitle,
    projTitle,
    locale
  )

  return {
    navItems,
    hasNav: navItems.length > 0,
    hasSideNav: materialsPath !== '',
    sideNavTitle: tConsole(locale, workspace === '' ? 'nav.orgMaterials' : 'nav.wsMaterials'),
    domainNavItems,
    // A crumb below the first one is drawn after a separator.
    crumbs: crumbs.map((crumb, index) => ({ ...crumb, nested: index > 0 })),
    // The switch names no workspace, so it only shows right after the workspace in the trail.
    showWorkspaceSwitch: crumbs.at(-1)?.id === 'workspace',
    workspaceMenuItems,
    hasNoWorkspaces: workspaceMenuItems.length === 0,
    tenantMenuItems
  }
}

export default defineDerive({ reads: ['session', 'ui', 'catalog'], compute: 'computeShellNavView' })
