/** Reactive derivation for scoped rail navigation, breadcrumbs, and cross-level command palette. */
import { defineDerive, normalizeUiLocale } from '@migaia/part-host'
import { CONSOLE_DEFAULT_LOCALE } from '../helpers/preferences.ts'
import type { ITianshuTenantMenuItem } from '@migaia/part-plugin-shadcn'
import { navigateTo } from '../helpers/nav.ts'
import { buildScopedRail } from '../helpers/rail-scope.ts'
import { scopePagePath } from '../helpers/scope-paths.ts'
import { buildShellCrumbs } from '../helpers/shell-crumbs.ts'
import { buildDomainNavItems } from '../helpers/shell-nav-helpers.ts'
import { parseMe, resolveTenantLabel } from '../helpers/shell-parse.ts'
import { tConsole } from '../messages/console.ts'

/** Computes per-level scoped rail, breadcrumbs, tenant/workspace switchers, and `⌘K` palette rows. */
/** Letter shown in the rail avatar: the first letter of the switch title, `T` when it is blank. */
function railAvatarLetter(title: string): string {
  return title.trim().slice(0, 1) || 'T'
}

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
  const activeWsItem = wsList.find((w) => w.id === workspace) ?? wsList[0]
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
    projCount: projList.filter((p) => !p.workspace || p.workspace === workspace || workspace === '')
      .length,
    memberCount: Array.isArray(c.members) ? c.members.length : 0,
    buildCount: Array.isArray(c.builds) ? c.builds.length : 0
  })
  const domainNavItems =
    scoped.scopeLevel === 'project'
      ? []
      : buildDomainNavItems(
          {
            governanceHref: tenant === '' ? '' : scopePagePath(tenant, workspace, 'governance'),
            onGovernance:
              tenant !== '' && currentPath === scopePagePath(tenant, workspace, 'governance'),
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

  /** Title of the rail tenant switch: the scope card, the active workspace, or a none hint. */
  const workspaceSwitcherTitle =
    scoped.scopeCardTitle || activeWsItem?.title || tConsole(locale, 'workspace.noneSelected')
  return {
    ...scoped,
    showDomainNav: scoped.scopeLevel !== 'project' && domainNavItems.length > 0,
    hasSecondaryNav: scoped.secondaryNavItems.length > 0,
    hasFooterNav: scoped.footerNavItems.length > 0,
    crumbs,
    workspaceSwitcherTitle,
    railTenantAvatar: railAvatarLetter(workspaceSwitcherTitle),
    workspaceSwitcherMeta: scoped.scopeCardMeta || tenantName,
    workspaceMenuItems,
    hasNoWorkspaces: workspaceMenuItems.length === 0,
    tenantMenuItems,
    domainNavItems
  }
}

export default defineDerive({ reads: ['session', 'ui', 'catalog'], compute: 'computeShellNavView' })
