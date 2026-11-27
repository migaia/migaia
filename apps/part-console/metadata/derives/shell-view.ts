/** Reactive derivation projecting all shell rail, header, menu, breadcrumb, and toast models. */
import { defineDerive } from '@migaia/part-host'
import type {
  ITianshuCrumb,
  ITianshuRailNavItem,
  ITianshuRailWorkspace,
  ITianshuSegmentOption,
  ITianshuTenantMenuItem,
  ITianshuToastItem
} from '@migaia/part-plugin-shadcn'
import { formatMessage } from '@migaia/part-runtime'
import { navigateTo } from '../helpers/nav.ts'
import { tConsole } from '../messages/console.ts'

type ITenantItem = {
  readonly id: string
  readonly name: string
  readonly kind: string
  readonly role?: string
  readonly isDefaultPersonal: boolean
}

function parseMe(raw: unknown) {
  const root = raw as { readonly output?: Record<string, unknown> } & Record<string, unknown> | undefined
  const user = (root?.output?.user ?? root?.user) as Record<string, unknown> | undefined
  const rawTenants = (root?.output?.tenants ?? root?.tenants ?? []) as readonly Record<string, unknown>[]
  const userDisplayName = typeof user?.displayName === 'string' ? user.displayName : ''
  const tenants: ITenantItem[] = []
  for (const item of rawTenants) {
    const id = typeof item.id === 'string' ? item.id : ''
    if (id === '') continue
    const name = typeof item.name === 'string' ? item.name.trim() : ''
    const kind = typeof item.kind === 'string' ? item.kind : 'personal'
    const role = typeof item.role === 'string' ? item.role : undefined
    const isPersonal = kind !== 'team'
    const isDefaultPersonal =
      isPersonal &&
      (item.defaultName === true ||
        item.isDefaultPersonal === true ||
        name === '' ||
        name === id ||
        (userDisplayName !== '' &&
          (name === formatMessage(tConsole('zh', 'tenant.personalWorkspace'), { name: userDisplayName }) ||
            name === formatMessage(tConsole('en', 'tenant.personalWorkspace'), { name: userDisplayName }))))
    tenants.push({ id, name, kind, isDefaultPersonal, ...(role !== undefined ? { role } : {}) })
  }
  return {
    userId: typeof user?.id === 'string' ? user.id : '',
    userDisplayName,
    userEmail: typeof user?.email === 'string' ? user.email : '',
    tenants
  }
}

function resolveTenantLabel(matched: ITenantItem | undefined, tenantId: string, userName: string, locale: string): string {
  const rawName = matched?.name ?? ''
  if (rawName === 'Demo' || tenantId === 'demo') return tConsole(locale, 'tenant.demoLabel')
  if (matched !== undefined && !matched.isDefaultPersonal && rawName !== '' && rawName !== tenantId) return rawName
  if (userName !== '' && userName !== tConsole(locale, 'user.menu')) {
    return formatMessage(tConsole(locale, 'tenant.personalWorkspace'), { name: userName })
  }
  return tConsole(locale, 'tenant.personalKind')
}

function leafCrumb(path: string, locale: string): { readonly id: string; readonly label: string } | undefined {
  if (path.endsWith('/members')) return { id: 'members', label: tConsole(locale, 'nav.members') }
  if (path.endsWith('/presets')) return { id: 'presets', label: tConsole(locale, 'nav.presets') }
  if (path.endsWith('/audit')) return { id: 'audit', label: tConsole(locale, 'nav.audit') }
  if (path.endsWith('/settings')) return { id: 'settings', label: tConsole(locale, 'nav.tenantSettings') }
  if (path === '/me') return { id: 'profile', label: tConsole(locale, 'nav.profile') }
  return undefined
}

/** Computes all shell props from `session`, `ui`, and `catalog` stores. */
export function computeShellView(stores: {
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
  const userName = String(s.displayName || me.userDisplayName || s.email || me.userEmail || tConsole(locale, 'user.menu'))
  const userEmail = String(s.email || me.userEmail || '') || undefined
  const matched = me.tenants.find((t) => t.id === tenant)
  const tenantName = resolveTenantLabel(matched, tenant, userName, locale)
  const isReadOnlyDemo = matched?.name === 'Demo' || tenant === 'demo' || matched?.role === 'viewer'
  const tenantMeta = isReadOnlyDemo
    ? tConsole(locale, 'tenant.readOnlyTag')
    : matched?.kind === 'team'
      ? tConsole(locale, 'tenant.teamKind')
      : tConsole(locale, 'tenant.personalKind')

  const rawWs = Array.isArray(c.workspaces) ? (c.workspaces as readonly Record<string, unknown>[]) : []
  const rawProj = Array.isArray(c.projects) ? (c.projects as readonly Record<string, unknown>[]) : []
  const wsList = rawWs
    .filter((w) => typeof w.id === 'string' && w.id !== '')
    .map((w) => ({ id: String(w.id), title: typeof w.title === 'string' && w.title.trim() !== '' ? w.title.trim() : String(w.id) }))
  const projList = rawProj
    .filter((p) => typeof p.id === 'string' && p.id !== '')
    .map((p) => ({
      id: String(p.id),
      title: typeof p.title === 'string' && p.title.trim() !== '' ? p.title.trim() : String(p.id),
      workspace: typeof p.workspace === 'string' ? p.workspace : undefined
    }))

  const tPrefix = tenant !== '' ? `/t/${encodeURIComponent(tenant)}` : ''
  const expandedWs = workspace || wsList[0]?.id || ''
  const railWorkspaces: readonly ITianshuRailWorkspace[] = wsList.map((ws) => {
    const isActiveWs = ws.id === workspace
    const children = ws.id === expandedWs ? projList.filter((p) => p.workspace === undefined || p.workspace === ws.id) : []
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
    return {
      id: t.id,
      name: resolveTenantLabel(t, t.id, userName, locale),
      active: t.id === tenant,
      readOnly: isDemo,
      readOnlyLabel: isDemo ? tConsole(locale, 'tenant.readOnlyTag') : undefined,
      onSelect: () => navigateTo(`/t/${encodeURIComponent(t.id)}`)
    }
  })

  const tenantPages: readonly ITianshuRailNavItem[] =
    tPrefix === ''
      ? []
      : [
          { id: 'members', label: tConsole(locale, 'nav.members'), iconName: 'users', href: `${tPrefix}/members`, active: currentPath === `${tPrefix}/members`, onClick: () => navigateTo(`${tPrefix}/members`) },
          { id: 'presets', label: tConsole(locale, 'nav.presets'), iconName: 'layers', href: `${tPrefix}/presets`, active: currentPath === `${tPrefix}/presets`, onClick: () => navigateTo(`${tPrefix}/presets`) },
          { id: 'audit', label: tConsole(locale, 'nav.audit'), iconName: 'log', href: `${tPrefix}/audit`, active: currentPath === `${tPrefix}/audit`, onClick: () => navigateTo(`${tPrefix}/audit`) },
          ...(!isReadOnlyDemo ? [{ id: 'tenant-settings', label: tConsole(locale, 'nav.tenantSettings'), iconName: 'gear' as const, href: `${tPrefix}/settings`, active: currentPath === `${tPrefix}/settings`, onClick: () => navigateTo(`${tPrefix}/settings`) }] : [])
        ]

  const crumbs: ITianshuCrumb[] = []
  const leaf = workspace === '' && project === '' ? leafCrumb(currentPath, locale) : undefined
  if (tenant !== '') crumbs.push({ id: 'tenant', label: tenantName, href: tPrefix, current: workspace === '' && project === '' && leaf === undefined, onClick: () => navigateTo(tPrefix) })
  if (leaf !== undefined) {
    crumbs.push({ id: leaf.id, label: leaf.label, current: true })
  } else {
    if (workspace !== '') {
      const wsHref = `${tPrefix}/w/${encodeURIComponent(workspace)}`
      crumbs.push({ id: 'workspace', label: wsList.find((w) => w.id === workspace)?.title ?? workspace, href: wsHref, current: project === '', onClick: () => navigateTo(wsHref) })
    }
    if (project !== '') {
      const pHref = `${tPrefix}/w/${encodeURIComponent(workspace)}/p/${encodeURIComponent(project)}`
      crumbs.push({ id: 'project', label: projList.find((p) => p.id === project)?.title ?? project, href: pHref, current: true, onClick: () => navigateTo(pHref) })
    }
  }

  const themeOptions: readonly ITianshuSegmentOption[] = [
    { id: 'light', label: tConsole(locale, 'user.themeLight') },
    { id: 'dark', label: tConsole(locale, 'user.themeDark') },
    { id: 'system', label: tConsole(locale, 'user.themeSystem') }
  ]
  const localeOptions: readonly ITianshuSegmentOption[] = [
    { id: 'zh', label: tConsole(locale, 'user.localeZh') },
    { id: 'en', label: tConsole(locale, 'user.localeEn') }
  ]
  const toast = String(s.statusMessage ?? '')
  const activeToasts: readonly ITianshuToastItem[] =
    toast !== '' && toast !== String(u.dismissedToast ?? '')
      ? [{ id: toast, message: toast, tone: 'ok', durationMs: 3500 }]
      : []

  return {
    tenantName,
    tenantMeta,
    isReadOnlyDemo,
    canWrite: !isReadOnlyDemo,
    userName,
    userEmail,
    userInitial: (userName.trim().slice(0, 1) || 'U').toUpperCase(),
    quickLocaleLabel: locale === 'zh' ? tConsole(locale, 'user.localeShortZh') : tConsole(locale, 'user.localeShortEn'),
    crumbs,
    railWorkspaces,
    tenantMenuItems,
    tenantPages,
    themeOptions,
    localeOptions,
    activeToasts,
    hasError: String(s.errorMessage ?? '').trim() !== '',
    errorMessage: String(s.errorMessage ?? ''),
    paletteRows: [
      ...(tenant !== '' ? [{ id: tPrefix, label: tenantName, path: tPrefix }] : []),
      ...tenantPages.map((p) => ({ id: p.href ?? p.id, label: p.label, path: p.href ?? '' })),
      { id: '/me', label: tConsole(locale, 'nav.profile'), path: '/me' }
    ].filter((r) => {
      const q = String(u.paletteQuery ?? '').trim().toLowerCase()
      return q === '' || r.label.toLowerCase().includes(q) || r.path.toLowerCase().includes(q)
    })
  }
}

export default defineDerive({
  reads: ['session', 'ui', 'catalog'],
  compute: 'computeShellView'
})
