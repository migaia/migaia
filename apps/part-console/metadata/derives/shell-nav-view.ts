/** Reactive derivation for scoped rail navigation, breadcrumbs, and cross-level command palette. */
import { defineDerive } from '@migaia/part-host'
import type { ITianshuRailWorkspace, ITianshuTenantMenuItem } from '@migaia/part-plugin-shadcn'
import { navigateTo } from '../helpers/nav.ts'
import { buildScopedRail } from '../helpers/rail-scope.ts'
import { buildShellCrumbs } from '../helpers/shell-crumbs.ts'
import { buildDomainNavItems } from '../helpers/shell-nav-helpers.ts'
import { parseMe, resolveTenantLabel } from '../helpers/shell-parse.ts'
import { buildTenantPages } from '../helpers/shell-tenant-nav.ts'
import { tConsole } from '../messages/console.ts'

/** Computes per-level scoped rail, breadcrumbs, tenant/workspace switchers, and `⌘K` palette rows. */
export function computeShellNavView(stores: {
  readonly session: Record<string, unknown>
  readonly ui: Record<string, unknown>
  readonly catalog: Record<string, unknown>
}) {
  const { session: s, ui: u, catalog: c } = stores
  const locale = s.locale === 'en' ? 'en' : 'zh'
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
  const roleLabel =
    currentRole === 'owner'
      ? tConsole(locale, 'role.owner')
      : currentRole === 'admin'
        ? tConsole(locale, 'role.admin')
        : tConsole(locale, 'role.memberReadOnly')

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
  const activeWsItem = wsList.find((w) => w.id === workspace) ?? wsList[0]
  const workspaceMenuItems = wsList.map((ws) => ({
    id: ws.id,
    name: ws.title,
    href: `${tPrefix}/w/${encodeURIComponent(ws.id)}`,
    active: ws.id === workspace
  }))
  const railWorkspaces: readonly ITianshuRailWorkspace[] = []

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

  const scoped = buildScopedRail({
    tenant,
    tenantName,
    workspace,
    wsTitle,
    project,
    projTitle,
    currentPath,
    isReadOnlyDemo,
    locale,
    wsCount: wsList.length,
    projCount: projList.filter((p) => !p.workspace || p.workspace === workspace || workspace === '').length,
    memberCount: Array.isArray(c.members) ? c.members.length : 0,
    buildCount: Array.isArray(c.builds) ? c.builds.length : 0,
    roleLabel
  })
  const domainNavItems =
    scoped.scopeLevel === 'project'
      ? []
      : buildDomainNavItems(tPrefix, String(u.expandedRailDomain ?? ''), locale)
  const tenantPages = buildTenantPages(tPrefix, currentPath, isReadOnlyDemo, locale)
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

  const q = String(u.paletteQuery ?? '')
    .trim()
    .toLowerCase()
  const paletteRows = [
    ...(tenant !== '' ? [{ id: tPrefix, label: tenantName, path: tPrefix }] : []),
    ...wsList.map((w) => ({
      id: `${tPrefix}/w/${w.id}`,
      label: `${w.title}`,
      path: `${tPrefix}/w/${encodeURIComponent(w.id)}`
    })),
    ...projList.map((p) => ({
      id: `${tPrefix}/w/${p.workspace ?? workspace}/p/${p.id}`,
      label: p.title,
      path: `${tPrefix}/w/${encodeURIComponent(p.workspace ?? workspace)}/p/${encodeURIComponent(p.id)}`
    })),
    ...tenantPages.map((p) => ({ id: p.href ?? p.id, label: p.label, path: p.href ?? '' })),
    { id: '/me', label: tConsole(locale, 'nav.profile'), path: '/me' }
  ].filter((r) => q === '' || r.label.toLowerCase().includes(q) || r.path.toLowerCase().includes(q))

  return {
    ...scoped,
    showDomainNav: scoped.scopeLevel !== 'project' && domainNavItems.length > 0,
    hasSecondaryNav: scoped.secondaryNavItems.length > 0,
    hasFooterNav: scoped.footerNavItems.length > 0,
    crumbs,
    railWorkspaces,
    workspaceSwitcherTitle:
      scoped.scopeCardTitle || activeWsItem?.title || tConsole(locale, 'workspace.noneSelected'),
    workspaceSwitcherMeta: scoped.scopeCardMeta || tenantName,
    workspaceMenuItems,
    hasNoWorkspaces: workspaceMenuItems.length === 0,
    tenantMenuItems,
    domainNavItems,
    tenantPages,
    paletteRows
  }
}

export default defineDerive({ reads: ['session', 'ui', 'catalog'], compute: 'computeShellNavView' })
