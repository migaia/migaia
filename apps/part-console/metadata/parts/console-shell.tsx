/**
 * Normative 天枢 (Tianshu) console pivot shell (`console-shell`) built directly on shared
 * `@migaia/part-plugin-shadcn` components (`TianshuAppShell`, `TianshuRailTree`,
 * `TianshuHeaderBar`, `TianshuTenantMenu`, `TianshuAvatarMenu`, `TianshuToastStack`):
 * - Fixed 248px rail with brand row, interactive tenant card (opening `TianshuTenantMenu` with
 *   all user tenants including read-only Demo + tenant-level pages), and workspace -> project
 *   tree (zero bottom rail nav block, zero stray footer card).
 * - Sticky 56px header with connected-point breadcrumb showing current page as lit last point on
 *   tenant-level pages, ⌘K command palette, quick theme/locale controls, and top-right avatar
 *   opening `TianshuAvatarMenu` (user-level only with unified `TianshuSegmentedControl`).
 * - Bottom-right transient auto-dismiss `TianshuToastStack` (zero layout shift, clears on nav).
 */
import { useEffect, useState, type KeyboardEvent, type MouseEvent, type ReactNode } from 'react'
import { definePart, type IRootProps } from '@migaia/part-host'
import {
  TianshuAlert,
  TianshuAppShell,
  TianshuAvatarMenu,
  TianshuHeaderBar,
  TianshuRailTree,
  TianshuTenantMenu,
  TianshuToastStack,
  type ITianshuCrumb,
  type ITianshuRailNavItem,
  type ITianshuRailWorkspace,
  type ITianshuSegmentOption,
  type ITianshuTenantMenuItem,
  type ITianshuToastItem
} from '@migaia/part-plugin-shadcn'
import {
  applyThemeMode,
  navigateTo,
  saveLocalePreference,
  saveThemePreference,
  type ConsoleLocale,
  type ConsoleThemeMode
} from '../helpers/preferences.ts'
import { tConsole, type IConsoleMessageKey } from '../messages/console.ts'

/** Normalized tenant entry extracted from `catalog.me`. */
type ITenantSummary = {
  readonly id: string
  readonly name: string
  readonly kind: string
  readonly role?: string
}

/** Normalized workspace entry extracted from `catalog.workspaces`. */
type IWorkspaceSummary = {
  readonly id: string
  readonly title: string
}

/** Normalized project entry extracted from `catalog.projects`. */
type IProjectSummary = {
  readonly id: string
  readonly title: string
  readonly workspace?: string
}

/** One clickable destination in the ⌘K command palette. */
type INavItem = {
  readonly path: string
  readonly label: string
}

/** Props accepted by `ConsoleShell`. */
type IConsoleShellProps = {
  readonly tenant?: string
  readonly workspace?: string
  readonly project?: string
  readonly userId?: string
  readonly displayName?: string
  readonly email?: string
  readonly locale?: string
  readonly theme?: string
  readonly toast?: string
  readonly errorMessage?: string
  readonly me?: unknown
  readonly workspaces?: unknown
  readonly projects?: unknown
  readonly onThemeChange?: (mode: ConsoleThemeMode) => void
  readonly onLocaleChange?: (locale: ConsoleLocale) => void
  readonly onLogout?: () => void
  readonly children?: ReactNode
} & IRootProps

/** Ordered region selectors cycled by `F6`. */
const FOCUS_REGIONS = [
  '[data-console-region="rail"]',
  '[data-console-region="topbar"]',
  '[data-console-region="main"]'
] as const

/** Focuses the next console landmark region on `F6` (Shift+F6 reverses). */
function cycleRegionFocus(reverse: boolean): void {
  if (typeof globalThis.document === 'undefined') return
  const active = globalThis.document.activeElement
  let currentIndex = -1
  for (let i = 0; i < FOCUS_REGIONS.length; i += 1) {
    const el = globalThis.document.querySelector(FOCUS_REGIONS[i])
    if (el !== null && active !== null && el.contains(active)) {
      currentIndex = i
      break
    }
  }
  const nextIndex =
    (currentIndex + (reverse ? -1 : 1) + FOCUS_REGIONS.length) % FOCUS_REGIONS.length
  const target = globalThis.document.querySelector<HTMLElement>(FOCUS_REGIONS[nextIndex])
  target?.focus()
}

/** Extracts user profile and accessible tenant list from a `catalog.me` response. */
function parseMePayload(raw: unknown): {
  readonly userDisplayName: string
  readonly userEmail: string
  readonly userId: string
  readonly tenants: readonly ITenantSummary[]
} {
  const root = raw as
    | {
        readonly output?: {
          readonly user?: {
            readonly id?: string
            readonly displayName?: string
            readonly email?: string
          }
          readonly tenants?: readonly Record<string, unknown>[]
        }
        readonly user?: {
          readonly id?: string
          readonly displayName?: string
          readonly email?: string
        }
        readonly tenants?: readonly Record<string, unknown>[]
      }
    | undefined
  const user = root?.output?.user ?? root?.user
  const rawTenants = root?.output?.tenants ?? root?.tenants ?? []
  const tenants: ITenantSummary[] = []
  for (const item of rawTenants) {
    const id = typeof item.id === 'string' ? item.id : ''
    if (id === '') continue
    const name = typeof item.name === 'string' && item.name.trim() !== '' ? item.name.trim() : ''
    const kind = typeof item.kind === 'string' ? item.kind : 'personal'
    const role = typeof item.role === 'string' ? item.role : undefined
    tenants.push({ id, name, kind, ...(role !== undefined ? { role } : {}) })
  }
  return {
    userId: typeof user?.id === 'string' ? user.id : '',
    userDisplayName: typeof user?.displayName === 'string' ? user.displayName : '',
    userEmail: typeof user?.email === 'string' ? user.email : '',
    tenants
  }
}

/**
 * Formats a tenant's human display name in the active locale. Default personal tenant names localize
 * via `tenant.personalWorkspace`; explicitly customized names and team/Demo tenant names are
 * preserved cleanly.
 */
function formatTenantName(
  matched: ITenantSummary | undefined,
  tenantId: string,
  userName: string,
  locale: string
): string {
  const isPersonal = matched === undefined || matched.kind !== 'team'
  const rawName = matched?.name ?? ''
  if (rawName === 'Demo' || tenantId === 'demo') {
    return tConsole(locale, 'tenant.demoLabel')
  }
  if (!isPersonal && rawName !== '' && rawName !== tenantId) {
    return rawName
  }
  if (
    rawName !== '' &&
    rawName !== tenantId &&
    !rawName.endsWith(' 的空间') &&
    !rawName.endsWith("'s space")
  ) {
    return rawName
  }
  if (userName !== '' && userName !== tConsole(locale, 'user.menu')) {
    return tConsole(locale, 'tenant.personalWorkspace').replace('{name}', userName)
  }
  return tConsole(locale, 'tenant.personalKind')
}

/** Extracts workspace summaries from `catalog.workspaces`. */
function parseWorkspaces(raw: unknown): readonly IWorkspaceSummary[] {
  if (!Array.isArray(raw)) return []
  const out: IWorkspaceSummary[] = []
  for (const item of raw) {
    const rec = item as Record<string, unknown>
    const id = typeof rec.id === 'string' ? rec.id : ''
    if (id === '') continue
    const title = typeof rec.title === 'string' && rec.title.trim() !== '' ? rec.title.trim() : id
    out.push({ id, title })
  }
  return out
}

/** Extracts project summaries from `catalog.projects`. */
function parseProjects(raw: unknown): readonly IProjectSummary[] {
  if (!Array.isArray(raw)) return []
  const out: IProjectSummary[] = []
  for (const item of raw) {
    const rec = item as Record<string, unknown>
    const id = typeof rec.id === 'string' ? rec.id : ''
    if (id === '') continue
    const title = typeof rec.title === 'string' && rec.title.trim() !== '' ? rec.title.trim() : id
    const ws = typeof rec.workspace === 'string' ? rec.workspace : undefined
    out.push({ id, title, ...(ws !== undefined ? { workspace: ws } : {}) })
  }
  return out
}

/** Handles SPA anchor click without full browser reload. */
function handleNavClick(e: MouseEvent<HTMLElement>, path: string): void {
  if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return
  e.preventDefault()
  navigateTo(path)
}

/** Creates an SPA click handler compatible with `() => void` slots on shared `Tianshu*` items. */
function makeSpaClick(path: string): () => void {
  return ((event?: MouseEvent<HTMLElement>) => {
    if (event !== undefined) handleNavClick(event, path)
    else navigateTo(path)
  }) as () => void
}

/** Filters command palette items by case-insensitive substring match in O(n). */
function filterNavItems(items: readonly INavItem[], query: string): readonly INavItem[] {
  const q = query.trim().toLowerCase()
  if (q === '') return items
  const out: INavItem[] = []
  for (const item of items) {
    if (item.label.toLowerCase().includes(q) || item.path.toLowerCase().includes(q)) {
      out.push(item)
    }
  }
  return out
}

/** Inverts a boolean state flag without nested inline callbacks. */
function invertBoolean(value: boolean): boolean {
  return !value
}

/** Persists and emits a theme mode selection. */
function applyAndSaveTheme(
  mode: ConsoleThemeMode,
  userId: string,
  onThemeChange?: (mode: ConsoleThemeMode) => void
): void {
  saveThemePreference(mode, userId)
  onThemeChange?.(mode)
}

/** Persists and emits a UI locale selection. */
function applyAndSaveLocale(
  next: ConsoleLocale,
  userId: string,
  onLocaleChange?: (locale: ConsoleLocale) => void
): void {
  saveLocalePreference(next, userId)
  onLocaleChange?.(next)
}

/** Navigates to the first matching command palette item when Enter is pressed. */
function handlePaletteEnter(
  event: KeyboardEvent<HTMLInputElement>,
  items: readonly INavItem[],
  setPaletteOpen: (open: boolean) => void
): void {
  if (event.key === 'Enter' && items.length > 0) {
    event.preventDefault()
    setPaletteOpen(false)
    navigateTo(items[0].path)
  }
}

/** Controller managing global keyboard shortcuts (`Ctrl/⌘+K`, `F6`, `Escape`) for `ConsoleShell`. */
class ShellShortcutBinder {
  /** Setter toggling command palette open state. */
  readonly #setPaletteOpen: (updater: boolean | ((prev: boolean) => boolean)) => void
  /** Setter resetting command palette search text. */
  readonly #setPaletteQuery: (value: string) => void
  /** Setter closing the user menu. */
  readonly #setMenuOpen: (value: boolean) => void
  /** Setter closing the tenant switcher menu. */
  readonly #setTenantMenuOpen: (value: boolean) => void

  /** Creates a shortcut binder wired to shell state setters. */
  constructor(
    setPaletteOpen: (updater: boolean | ((prev: boolean) => boolean)) => void,
    setPaletteQuery: (value: string) => void,
    setMenuOpen: (value: boolean) => void,
    setTenantMenuOpen: (value: boolean) => void
  ) {
    this.#setPaletteOpen = setPaletteOpen
    this.#setPaletteQuery = setPaletteQuery
    this.#setMenuOpen = setMenuOpen
    this.#setTenantMenuOpen = setTenantMenuOpen
  }

  /** Handles one window `keydown` event. */
  readonly handleKeyDown = (event: globalThis.KeyboardEvent): void => {
    if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k') {
      event.preventDefault()
      this.#setPaletteOpen(invertBoolean)
      this.#setPaletteQuery('')
      return
    }
    if (event.key === 'F6') {
      event.preventDefault()
      cycleRegionFocus(event.shiftKey)
      return
    }
    if (event.key === 'Escape') {
      this.#setPaletteOpen(false)
      this.#setMenuOpen(false)
      this.#setTenantMenuOpen(false)
    }
  }

  /** Attaches the listener to `window` and returns the cleanup disposer. */
  attach(): () => void {
    globalThis.window?.addEventListener('keydown', this.handleKeyDown)
    return () => globalThis.window?.removeEventListener('keydown', this.handleKeyDown)
  }
}

export default definePart({
  component: 'ConsoleShell',
  container: true,
  props: {
    tenant: 'string',
    workspace: 'string',
    project: 'string',
    userId: 'string',
    displayName: 'string',
    email: 'string',
    locale: 'string',
    theme: 'string',
    toast: 'string',
    errorMessage: 'string',
    me: 'object',
    workspaces: 'array',
    projects: 'array'
  },
  events: ['themeChange', 'localeChange', 'logout'],
  eventPayloads: {
    themeChange: { type: 'enum', options: ['light', 'dark', 'system'] },
    localeChange: { type: 'enum', options: ['zh', 'en'] },
    logout: { type: 'shape', fields: {} }
  }
})

/** Builds the rail workspace -> project tree for `TianshuRailTree`. */
function buildRailWorkspaces(
  tenant: string,
  activeWorkspace: string,
  activeProject: string,
  workspaces: readonly IWorkspaceSummary[],
  projects: readonly IProjectSummary[]
): readonly ITianshuRailWorkspace[] {
  const tPrefix = `/t/${encodeURIComponent(tenant)}`
  const list: IWorkspaceSummary[] = [...workspaces]
  if (activeWorkspace !== '' && !list.some((w) => w.id === activeWorkspace)) {
    list.unshift({ id: activeWorkspace, title: activeWorkspace })
  }
  const expandedWorkspaceId = activeWorkspace !== '' ? activeWorkspace : (list[0]?.id ?? '')
  return list.map((ws) => {
    const isActiveWs = ws.id === activeWorkspace
    const showChildren = ws.id === expandedWorkspaceId
    const wsProjects: IProjectSummary[] = showChildren
      ? projects.filter((p) => p.workspace === undefined || p.workspace === ws.id)
      : []
    if (isActiveWs && activeProject !== '' && !wsProjects.some((p) => p.id === activeProject)) {
      wsProjects.unshift({ id: activeProject, title: activeProject, workspace: ws.id })
    }
    const wsHref = `${tPrefix}/w/${encodeURIComponent(ws.id)}`
    return {
      id: ws.id,
      name: ws.title,
      count: wsProjects.length > 0 ? wsProjects.length : undefined,
      active: isActiveWs && activeProject === '',
      onPath: isActiveWs && activeProject !== '',
      href: wsHref,
      onClick: makeSpaClick(wsHref),
      projects: wsProjects.map((proj) => {
        const pHref = `${tPrefix}/w/${encodeURIComponent(ws.id)}/p/${encodeURIComponent(proj.id)}`
        return {
          id: proj.id,
          name: proj.title,
          active: isActiveWs && proj.id === activeProject,
          statusTone: isActiveWs && proj.id === activeProject ? 'ok' : undefined,
          href: pHref,
          onClick: makeSpaClick(pHref)
        }
      })
    }
  })
}

/** Builds tenant-level navigation items rendered inside `TianshuTenantMenu`. */
function buildTenantMenuPages(
  locale: string,
  tenant: string,
  currentPath: string
): readonly ITianshuRailNavItem[] {
  const tPrefix = tenant !== '' ? `/t/${encodeURIComponent(tenant)}` : ''
  if (tPrefix === '') return []
  return [
    {
      id: 'members',
      label: tConsole(locale, 'nav.members'),
      iconName: 'users',
      href: `${tPrefix}/members`,
      active: currentPath === `${tPrefix}/members`,
      onClick: makeSpaClick(`${tPrefix}/members`)
    },
    {
      id: 'presets',
      label: tConsole(locale, 'nav.presets'),
      iconName: 'layers',
      href: `${tPrefix}/presets`,
      active: currentPath === `${tPrefix}/presets`,
      onClick: makeSpaClick(`${tPrefix}/presets`)
    },
    {
      id: 'audit',
      label: tConsole(locale, 'nav.audit'),
      iconName: 'log',
      href: `${tPrefix}/audit`,
      active: currentPath === `${tPrefix}/audit`,
      onClick: makeSpaClick(`${tPrefix}/audit`)
    },
    {
      id: 'tenant-settings',
      label: tConsole(locale, 'nav.tenantSettings'),
      iconName: 'gear',
      href: `${tPrefix}/settings`,
      active: currentPath === `${tPrefix}/settings`,
      onClick: makeSpaClick(`${tPrefix}/settings`)
    }
  ]
}

/** Resolves the current tenant-level page label for the lit last breadcrumb segment (R9). */
function resolveTenantLeafPageLabel(
  currentPath: string,
  locale: string
): { readonly id: string; readonly label: string } | undefined {
  if (currentPath.endsWith('/members')) {
    return { id: 'members', label: tConsole(locale, 'nav.members') }
  }
  if (currentPath.endsWith('/presets')) {
    return { id: 'presets', label: tConsole(locale, 'nav.presets') }
  }
  if (currentPath.endsWith('/audit')) {
    return { id: 'audit', label: tConsole(locale, 'nav.audit') }
  }
  if (currentPath.endsWith('/settings')) {
    return { id: 'settings', label: tConsole(locale, 'nav.tenantSettings') }
  }
  if (currentPath === '/me') {
    return { id: 'profile', label: tConsole(locale, 'nav.profile') }
  }
  return undefined
}

/** Builds connected-point header breadcrumbs using human names and lit current page (R9). */
function buildHeaderCrumbs(
  tenantName: string,
  tenant: string,
  workspaceTitle: string,
  workspace: string,
  projectTitle: string,
  project: string,
  currentPath: string,
  locale: string
): readonly ITianshuCrumb[] {
  const tHref = tenant !== '' ? `/t/${encodeURIComponent(tenant)}` : '/'
  const leafPage = resolveTenantLeafPageLabel(currentPath, locale)
  const hasRouteWorkspace =
    workspace !== '' && currentPath.includes(`/w/${encodeURIComponent(workspace)}`)
  const hasRouteProject =
    hasRouteWorkspace &&
    project !== '' &&
    currentPath.includes(`/p/${encodeURIComponent(project)}`)
  const crumbs: ITianshuCrumb[] = [
    {
      id: 'tenant',
      label: tenantName,
      href: tHref,
      current: !hasRouteWorkspace && leafPage === undefined,
      onClick: makeSpaClick(tHref)
    }
  ]
  if (leafPage !== undefined) {
    crumbs.push({
      id: leafPage.id,
      label: leafPage.label,
      href: currentPath,
      current: true,
      onClick: makeSpaClick(currentPath)
    })
    return crumbs
  }
  if (hasRouteWorkspace) {
    const wHref = `${tHref}/w/${encodeURIComponent(workspace)}`
    crumbs.push({
      id: 'workspace',
      label: workspaceTitle,
      href: wHref,
      current: !hasRouteProject,
      onClick: makeSpaClick(wHref)
    })
  }
  if (hasRouteProject) {
    const pHref = `${tHref}/w/${encodeURIComponent(workspace)}/p/${encodeURIComponent(project)}`
    crumbs.push({
      id: 'project',
      label: projectTitle,
      href: pHref,
      current: true,
      onClick: makeSpaClick(pHref)
    })
  }
  return crumbs
}

/** Normative 天枢 pivot console shell with Tenant Menu, Avatar Menu, and transient Toast Stack. */
export function ConsoleShell(props: IConsoleShellProps) {
  /** Active UI locale (`zh` or `en`). */
  const locale: ConsoleLocale = props.locale === 'en' ? 'en' : 'zh'
  /** Active theme preference (`light`, `dark`, or `system`). */
  const theme: ConsoleThemeMode =
    props.theme === 'light' || props.theme === 'system' ? props.theme : 'dark'
  /** Active route coordinates. */
  const tenant = props.tenant ?? ''
  const workspace = props.workspace ?? ''
  const project = props.project ?? ''
  /** Current browser pathname for active route indicators. */
  const currentPath = typeof globalThis.location === 'object' ? globalThis.location.pathname : '/'
  /** User avatar menu open state. */
  const [menuOpen, setMenuOpen] = useState(false)
  /** Tenant switcher + tenant pages menu open state. */
  const [tenantMenuOpen, setTenantMenuOpen] = useState(false)
  /** Command palette open state (`Ctrl/⌘+K`). */
  const [paletteOpen, setPaletteOpen] = useState(false)
  /** Command palette filter query. */
  const [paletteQuery, setPaletteQuery] = useState('')
  /** Dismissed toast message key so auto-dismiss hides transient confirmations cleanly. */
  const [dismissedToast, setDismissedToast] = useState('')

  useEffect(() => {
    applyThemeMode(theme)
  }, [theme])

  useEffect(() => {
    setDismissedToast('')
  }, [props.toast])

  useEffect(
    () =>
      new ShellShortcutBinder(
        setPaletteOpen,
        setPaletteQuery,
        setMenuOpen,
        setTenantMenuOpen
      ).attach(),
    []
  )

  const me = parseMePayload(props.me)
  const userName =
    props.displayName ||
    me.userDisplayName ||
    props.email ||
    me.userEmail ||
    tConsole(locale, 'user.menu')
  const userEmail = props.email || me.userEmail || undefined
  const matchedTenant = me.tenants.find((t) => t.id === tenant)
  const tenantName = formatTenantName(matchedTenant, tenant, userName, locale)
  const tenantMeta =
    matchedTenant?.name === 'Demo' || tenant === 'demo'
      ? tConsole(locale, 'tenant.readOnlyTag')
      : tConsole(locale, matchedTenant?.kind === 'team' ? 'tenant.teamKind' : 'tenant.personalKind')
  const workspaces = parseWorkspaces(props.workspaces)
  const projects = parseProjects(props.projects)
  const workspaceTitle = workspaces.find((w) => w.id === workspace)?.title ?? workspace
  const projectTitle = projects.find((p) => p.id === project)?.title ?? project
  const railWorkspaces = buildRailWorkspaces(tenant, workspace, project, workspaces, projects)
  const tenantPages = buildTenantMenuPages(locale, tenant, currentPath)
  const crumbs = buildHeaderCrumbs(
    tenantName,
    tenant,
    workspaceTitle,
    workspace,
    projectTitle,
    project,
    currentPath,
    locale
  )

  /** Accessible tenants formatted for `TianshuTenantMenu`. */
  const tenantMenuItems: readonly ITianshuTenantMenuItem[] = me.tenants.map((t) => {
    const label = formatTenantName(t, t.id, userName, locale)
    const isDemo = t.name === 'Demo' || t.id === 'demo'
    return {
      id: t.id,
      name: label,
      active: t.id === tenant,
      readOnly: isDemo,
      readOnlyLabel: isDemo ? tConsole(locale, 'tenant.readOnlyTag') : undefined,
      onSelect: () => navigateTo(`/t/${encodeURIComponent(t.id)}`)
    }
  })

  /** Segmented theme options for `TianshuAvatarMenu`. */
  const themeOptions: readonly ITianshuSegmentOption[] = [
    { id: 'light', label: tConsole(locale, 'user.themeLight') },
    { id: 'dark', label: tConsole(locale, 'user.themeDark') },
    { id: 'system', label: tConsole(locale, 'user.themeSystem') }
  ]

  /** Segmented locale options for `TianshuAvatarMenu`. */
  const localeOptions: readonly ITianshuSegmentOption[] = [
    { id: 'zh', label: tConsole(locale, 'user.localeZh') },
    { id: 'en', label: tConsole(locale, 'user.localeEn') }
  ]

  const paletteAll: INavItem[] = [
    ...(tenant !== '' ? [{ path: `/t/${encodeURIComponent(tenant)}`, label: tenantName }] : []),
    ...tenantPages
      .filter(
        (item): item is ITianshuRailNavItem & { readonly href: string } =>
          typeof item.href === 'string'
      )
      .map((item) => ({ path: item.href, label: item.label })),
    { path: '/me', label: tConsole(locale, 'nav.profile') }
  ]
  const paletteItems = filterNavItems(paletteAll, paletteQuery)
  const quickNextTheme: ConsoleThemeMode = theme === 'light' ? 'dark' : 'light'
  const quickNextLocale: ConsoleLocale = locale === 'zh' ? 'en' : 'zh'
  const effectiveUserId = props.userId || me.userId
  const userInitial = (userName.trim().slice(0, 1) || 'U').toUpperCase()

  /** Transient bottom-right toast list (R5: auto-dismiss, zero layout shift). */
  const activeToasts: readonly ITianshuToastItem[] =
    props.toast && props.toast.length > 0 && props.toast !== dismissedToast
      ? [{ id: props.toast, message: props.toast, tone: 'ok', durationMs: 3500 }]
      : []

  /** Fixed 248px rail (brand + interactive tenant card + workspace/project tree ONLY). */
  const railNode = (
    <div
      className="ts-tenant-menu-anchor"
      data-console-region="rail"
      data-testid="pivot-path"
      tabIndex={-1}
    >
      <TianshuRailTree
        brandTitle={tConsole(locale, 'app.title')}
        tenantName={tenantName}
        tenantMeta={tenantMeta}
        tenantMenuOpen={tenantMenuOpen}
        onTenantClick={() => {
          setMenuOpen(false)
          setTenantMenuOpen(invertBoolean)
        }}
        sectionLabel={tConsole(locale, 'nav.workspaces')}
        workspaces={railWorkspaces}
        emptyHint={<span>{tConsole(locale, 'common.empty')}</span>}
        ariaLabel={tConsole(locale, 'nav.railAria')}
      />
      <div className="ts-tenant-menu-popover" data-testid="tenant-switcher-menu">
        <TianshuTenantMenu
          open={tenantMenuOpen}
          onClose={() => setTenantMenuOpen(false)}
          switchSectionLabel={tConsole(locale, 'tenant.switchLabel')}
          tenants={tenantMenuItems}
          createTenantLabel={tConsole(locale, 'tenant.createBtn')}
          onCreateTenant={() => {
            if (tenant !== '') navigateTo(`/t/${encodeURIComponent(tenant)}/settings`)
          }}
          currentTenantLabel={tenantName}
          tenantPages={tenantPages}
        />
      </div>
    </div>
  )

  /** Sticky 56px header bar with crumbs, ⌘K search, quick toggles, and `TianshuAvatarMenu`. */
  const headerNode = (
    <div data-console-region="topbar" tabIndex={-1}>
      <TianshuHeaderBar
        crumbs={crumbs}
        crumbsAriaLabel={tConsole(locale, 'nav.pathAria')}
        searchPlaceholder={tConsole(locale, 'nav.searchPlaceholder')}
        onSearchClick={() => {
          setPaletteOpen(true)
          setPaletteQuery('')
        }}
        rightSlot={
          <div className="ts-header-utils">
            <button
              type="button"
              className="ts-icon-btn"
              data-testid="quick-theme-toggle"
              aria-label={tConsole(locale, 'user.theme')}
              onClick={() =>
                applyAndSaveTheme(quickNextTheme, effectiveUserId, props.onThemeChange)
              }
            >
              {theme === 'light' ? '☀' : '☾'}
            </button>
            <button
              type="button"
              className="ts-icon-btn"
              data-testid="quick-locale-toggle"
              aria-label={tConsole(locale, 'user.locale')}
              style={{ width: 'auto', padding: '0 8px', fontSize: '12px' }}
              onClick={() =>
                applyAndSaveLocale(quickNextLocale, effectiveUserId, props.onLocaleChange)
              }
            >
              {tConsole(locale, 'nav.localeToggle')}
            </button>
            <div className="ts-avatar-menu-anchor">
              <button
                type="button"
                className="ts-avatar-btn"
                data-testid="user-menu-trigger"
                aria-label={tConsole(locale, 'user.menu')}
                aria-expanded={menuOpen}
                onClick={() => {
                  setTenantMenuOpen(false)
                  setMenuOpen(invertBoolean)
                }}
              >
                {userInitial}
              </button>
              <div className="ts-avatar-menu-popover" data-testid="user-menu">
                <TianshuAvatarMenu
                  open={menuOpen}
                  onClose={() => setMenuOpen(false)}
                  userName={userName}
                  userEmail={userEmail}
                  themeLabel={tConsole(locale, 'user.theme')}
                  themeValue={theme}
                  themeOptions={themeOptions}
                  onThemeChange={(mode) =>
                    applyAndSaveTheme(
                      mode as ConsoleThemeMode,
                      effectiveUserId,
                      props.onThemeChange
                    )
                  }
                  localeLabel={tConsole(locale, 'user.locale')}
                  localeValue={locale}
                  localeOptions={localeOptions}
                  onLocaleChange={(next) =>
                    applyAndSaveLocale(next as ConsoleLocale, effectiveUserId, props.onLocaleChange)
                  }
                  profileLabel={tConsole(locale, 'nav.profile')}
                  profileHref="/me"
                  onProfileClick={makeSpaClick('/me')}
                  signOutLabel={
                    props.onLogout !== undefined ? tConsole(locale, 'profile.logoutBtn') : undefined
                  }
                  onSignOut={props.onLogout}
                />
              </div>
            </div>
          </div>
        }
      />
    </div>
  )

  return (
    <div {...(props.attrs as object)} style={props.style} data-console-shell="true">
      <TianshuAppShell rail={railNode} header={headerNode}>
        <div data-console-region="main" tabIndex={-1} style={{ display: 'grid', gap: 'var(--s6)' }}>
          {props.errorMessage && props.errorMessage.length > 0 ? (
            <div data-testid="console-error">
              <TianshuAlert
                lead={tConsole(locale, 'auth.alertLead')}
                message={props.errorMessage}
              />
            </div>
          ) : null}
          {props.children}
        </div>
      </TianshuAppShell>

      <div data-testid="console-toast-root">
        <TianshuToastStack
          items={activeToasts}
          onDismiss={(id) => setDismissedToast(id)}
        />
      </div>

      {paletteOpen ? (
        <div
          className="ts-palette-backdrop"
          data-testid="command-palette"
          onClick={() => setPaletteOpen(false)}
        >
          <div className="ts-palette-dialog" onClick={(e) => e.stopPropagation()}>
            <input
              type="text"
              className="ts-input"
              autoFocus
              value={paletteQuery}
              placeholder={tConsole(locale, 'nav.commandPlaceholder')}
              onChange={(e) => setPaletteQuery(e.target.value)}
              onKeyDown={(e) => handlePaletteEnter(e, paletteItems, setPaletteOpen)}
            />
            {paletteItems.length === 0 ? (
              <div className="ts-faint" style={{ padding: 'var(--s2)', fontSize: '13px' }}>
                {tConsole(locale, 'nav.noMatches')}
              </div>
            ) : (
              paletteItems.map((item) => (
                <a
                  key={item.path}
                  href={item.path}
                  className="ts-palette-item"
                  onClick={(e) => {
                    setPaletteOpen(false)
                    handleNavClick(e, item.path)
                  }}
                >
                  <span>{item.label}</span>
                  <span className="ts-mono">{item.path}</span>
                </a>
              ))
            )}
          </div>
        </div>
      ) : null}
    </div>
  )
}
