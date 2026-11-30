/** Reactive derivation for shell navigation rail, workspace switcher, breadcrumbs, and palette. */
import { defineDerive } from '@migaia/part-host'
import type { ITianshuRailWorkspace, ITianshuTenantMenuItem } from '@migaia/part-plugin-shadcn'
import { navigateTo } from '../helpers/nav.ts'
import { buildShellCrumbs } from '../helpers/shell-crumbs.ts'
import { buildTenantPages } from '../helpers/shell-tenant-nav.ts'
import { buildDomainNavItems } from '../helpers/shell-nav-helpers.ts'
import { parseMe, resolveTenantLabel } from '../helpers/shell-parse.ts'
import { tConsole } from '../messages/console.ts'

/** Computes left rail workspaces, governance domain tree, tenant nav, breadcrumbs, and palette rows. */
export function computeShellNavView(stores: {
  readonly session: Record<string, unknown>
  readonly ui: Record<string, unknown>
  readonly catalog: Record<string, unknown>
}) {
  const s = stores.session
  const u = stores.ui
  const c = stores.catalog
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
  const isReadOnlyDemo =
    matched?.name === 'Demo' || tenant === 'demo' || (matched?.role ?? 'member') === 'member'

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
  const expandedWs = workspace || wsList[0]?.id || ''
  const activeWsItem = wsList.find((w) => w.id === workspace) ?? wsList[0]
  const workspaceMenuItems = wsList.map((ws) => ({
    id: ws.id,
    name: ws.title,
    href: `${tPrefix}/w/${encodeURIComponent(ws.id)}`,
    active: ws.id === workspace
  }))
  const railWorkspaces: readonly ITianshuRailWorkspace[] = (
    activeWsItem !== undefined ? [activeWsItem] : wsList
  ).map((ws) => {
    const isActiveWs = ws.id === workspace
    const children =
      ws.id === expandedWs
        ? projList.filter((p) => p.workspace === undefined || p.workspace === ws.id)
        : []
    const wsHref = `${tPrefix}/w/${encodeURIComponent(ws.id)}`
    return {
      id: ws.id,
      name: ws.title,
      count: children.length > 0 ? children.length : undefined,
      active: isActiveWs && project === '',
      onPath: isActiveWs && project !== '',
      href: wsHref,
      onClick: () => navigateTo(wsHref),
      projects: children.map((p) => {
        const pHref = `${wsHref}/p/${encodeURIComponent(p.id)}`
        return {
          id: p.id,
          name: p.title,
          active: isActiveWs && p.id === project,
          statusTone: isActiveWs && p.id === project ? 'ok' : undefined,
          href: pHref,
          onClick: () => navigateTo(pHref)
        }
      })
    }
  })

  const tenantMenuItems: readonly ITianshuTenantMenuItem[] = me.tenants.map((t) => {
    const isDemo = t.name === 'Demo' || t.id === 'demo' || t.role === 'viewer'
    const href = `/t/${encodeURIComponent(t.id)}`
    return {
      id: t.id,
      name: resolveTenantLabel(t, t.id, userName, locale),
      href,
      active: t.id === tenant,
      readOnly: isDemo,
      readOnlyLabel: isDemo ? tConsole(locale, 'tenant.readOnlyTag') : undefined,
      onSelect: () => navigateTo(href)
    }
  })

  const domainNavItems = buildDomainNavItems(tPrefix, String(u.expandedRailDomain ?? ''), locale)
  const tenantPages = buildTenantPages(tPrefix, currentPath, isReadOnlyDemo, locale)
  const wsTitle = wsList.find((w) => w.id === workspace)?.title ?? workspace
  const projTitle = projList.find((p) => p.id === project)?.title ?? project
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
    ...tenantPages.map((p) => ({ id: p.href ?? p.id, label: p.label, path: p.href ?? '' })),
    { id: '/me', label: tConsole(locale, 'nav.profile'), path: '/me' }
  ].filter((r) => q === '' || r.label.toLowerCase().includes(q) || r.path.toLowerCase().includes(q))

  return {
    crumbs,
    railWorkspaces,
    workspaceSwitcherTitle: activeWsItem?.title ?? tConsole(locale, 'workspace.noneSelected'),
    workspaceSwitcherMeta: tenantName,
    workspaceMenuItems,
    hasNoWorkspaces: workspaceMenuItems.length === 0,
    tenantMenuItems,
    domainNavItems,
    tenantPages,
    paletteRows
  }
}

export default defineDerive({ reads: ['session', 'ui', 'catalog'], compute: 'computeShellNavView' })
