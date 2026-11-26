/**
 * Normative 天枢 (Tianshu) console pivot shell (`console-shell`) built directly on shared
 * `@migaia/part-plugin-shadcn` components (`TianshuAppShell`, `TianshuRailTree`,
 * `TianshuHeaderBar`): 248px fixed rail with localized tenant name switcher (never raw tenant ID),
 * connected workspace -> project path tree navigable on every view, crisp SVG rail icons, sticky
 * 56px header with connected-point breadcrumb, Ctrl/⌘K command palette, F6 region focus cycling,
 * visible error alert banner, and persisted theme/locale controls.
 */
import { useEffect, useState, type KeyboardEvent, type MouseEvent, type ReactNode } from 'react'
import { definePart, type IRootProps } from '@migaia/part-host'
import {
  TianshuAppShell,
  TianshuHeaderBar,
  TianshuRailTree,
  type ITianshuCrumb,
  type ITianshuRailNavItem,
  type ITianshuRailWorkspace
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

/** Crisp 16px SVG icon for rail navigation items matching `tianshu-reference.html`. */
function RailSvgIcon(props: { readonly kind: 'users' | 'layers' | 'log' | 'gear' | 'grid' }) {
  if (props.kind === 'users') {
    return (
      <svg className="ts-ico" viewBox="0 0 16 16" aria-hidden="true">
        <circle cx="6" cy="5.5" r="2.5" />
        <path d="M1.5 13.5c.6-2.3 2.4-3.5 4.5-3.5s3.9 1.2 4.5 3.5" />
        <path d="M11 3.2a2.4 2.4 0 0 1 0 4.6M12.5 10.3c1 .5 1.7 1.6 2 3.2" />
      </svg>
    )
  }
  if (props.kind === 'layers') {
    return (
      <svg className="ts-ico" viewBox="0 0 16 16" aria-hidden="true">
        <path d="M8 2 14 5 8 8 2 5Z" />
        <path d="m2 8 6 3 6-3M2 11l6 3 6-3" />
      </svg>
    )
  }
  if (props.kind === 'log') {
    return (
      <svg className="ts-ico" viewBox="0 0 16 16" aria-hidden="true">
        <path d="M3 2.5h10v11H3z" />
        <path d="M5.5 5.5h5M5.5 8h5M5.5 10.5h3" />
      </svg>
    )
  }
  if (props.kind === 'gear') {
    return (
      <svg className="ts-ico" viewBox="0 0 16 16" aria-hidden="true">
        <circle cx="8" cy="8" r="2.2" />
        <path d="M8 1.8v1.6M8 12.6v1.6M1.8 8h1.6M12.6 8h1.6M3.6 3.6l1.1 1.1M11.3 11.3l1.1 1.1M3.6 12.4l1.1-1.1M11.3 4.7l1.1-1.1" />
      </svg>
    )
  }
  return (
    <svg className="ts-ico" viewBox="0 0 16 16" aria-hidden="true">
      <rect x="2" y="2" width="5" height="5" rx="1" />
      <rect x="9" y="2" width="5" height="5" rx="1" />
      <rect x="2" y="9" width="5" height="5" rx="1" />
      <rect x="9" y="9" width="5" height="5" rx="1" />
    </svg>
  )
}

/** Focuses the next console landmark region on `F6` (Shift+F6 reverses). */
function cycleRegionFocus(reverse: boolean): void {
  if (typeof globalThis.document === 'undefined') return
  /** Active element currently holding focus. */
  const active = globalThis.document.activeElement
  /** Currently focused region index, or `-1`. */
  let currentIndex = -1
  for (let i = 0; i < FOCUS_REGIONS.length; i += 1) {
    const el = globalThis.document.querySelector(FOCUS_REGIONS[i])
    if (el !== null && active !== null && el.contains(active)) {
      currentIndex = i
      break
    }
  }
  /** Next index wrapped modulo fixed region count (3). */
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
  /** Unwrapped output record from `{ output: { user, tenants } }` or direct shape. */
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
  /** User object if present. */
  const user = root?.output?.user ?? root?.user
  /** Raw tenant array if present. */
  const rawTenants = root?.output?.tenants ?? root?.tenants ?? []
  /** Normalized tenants. */
  const tenants: ITenantSummary[] = []
  for (const item of rawTenants) {
    const id = typeof item.id === 'string' ? item.id : ''
    if (id === '') continue
    const name = typeof item.name === 'string' && item.name.trim() !== '' ? item.name.trim() : ''
    const kind = typeof item.kind === 'string' ? item.kind : 'personal'
    tenants.push({ id, name, kind })
  }
  return {
    userId: typeof user?.id === 'string' ? user.id : '',
    userDisplayName: typeof user?.displayName === 'string' ? user.displayName : '',
    userEmail: typeof user?.email === 'string' ? user.email : '',
    tenants
  }
}

/**
 * Formats a tenant's human display name in the active locale. Default personal tenant names (empty,
 * raw ID, or catalog's `"... 的空间"` default) localize via `tenant.personalWorkspace`; explicitly
 * customized names and team tenant names are preserved verbatim.
 */
function formatTenantName(
  matched: ITenantSummary | undefined,
  tenantId: string,
  userName: string,
  locale: string
): string {
  const isPersonal = matched === undefined || matched.kind !== 'team'
  const rawName = matched?.name ?? ''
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
  /** Normalized workspace rows. */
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
  /** Normalized project rows. */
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

/**
 * Creates an SPA click handler compatible with `() => void` slots on shared `Tianshu*` anchor
 * items.
 */
function makeSpaClick(path: string): () => void {
  return ((event?: MouseEvent<HTMLElement>) => {
    if (event !== undefined) handleNavClick(event, path)
    else navigateTo(path)
  }) as () => void
}

/** Filters command palette items by case-insensitive substring match in O(n). */
function filterNavItems(items: readonly INavItem[], query: string): readonly INavItem[] {
  /** Trimmed lowercase query string. */
  const q = query.trim().toLowerCase()
  if (q === '') return items
  /** Matched destinations. */
  const out: INavItem[] = []
  for (const item of items) {
    if (item.label.toLowerCase().includes(q) || item.path.toLowerCase().includes(q)) {
      out.push(item)
    }
  }
  return out
}

/** Renders the label for one theme mode option. */
function themeLabel(locale: string, mode: ConsoleThemeMode): string {
  /** Message key for `mode`. */
  const key: IConsoleMessageKey =
    mode === 'light' ? 'user.themeLight' : mode === 'dark' ? 'user.themeDark' : 'user.themeSystem'
  return tConsole(locale, key)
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

/**
 * Builds the rail workspace -> project tree for `TianshuRailTree`. Every workspace links to its
 * dedicated workspace route `/t/:tenant/w/:workspace` and displays child projects on all views.
 */
function buildRailWorkspaces(
  tenant: string,
  activeWorkspace: string,
  activeProject: string,
  workspaces: readonly IWorkspaceSummary[],
  projects: readonly IProjectSummary[]
): readonly ITianshuRailWorkspace[] {
  /** Encoded tenant route prefix. */
  const tPrefix = `/t/${encodeURIComponent(tenant)}`
  /** Effective list including active route workspace if catalog list has not hydrated yet. */
  const list: IWorkspaceSummary[] = [...workspaces]
  if (activeWorkspace !== '' && !list.some((w) => w.id === activeWorkspace)) {
    list.unshift({ id: activeWorkspace, title: activeWorkspace })
  }
  /** Default workspace whose fetched projects are expanded when on tenant home. */
  const expandedWorkspaceId = activeWorkspace !== '' ? activeWorkspace : (list[0]?.id ?? '')
  return list.map((ws) => {
    /** Whether this workspace matches the active route. */
    const isActiveWs = ws.id === activeWorkspace
    /** Whether this workspace should render its child projects in the rail tree. */
    const showChildren = ws.id === expandedWorkspaceId
    /** Projects belonging to this workspace. */
    const wsProjects: IProjectSummary[] = showChildren
      ? projects.filter((p) => p.workspace === undefined || p.workspace === ws.id)
      : []
    if (isActiveWs && activeProject !== '' && !wsProjects.some((p) => p.id === activeProject)) {
      wsProjects.unshift({ id: activeProject, title: activeProject, workspace: ws.id })
    }
    /** Dedicated workspace route (`/t/:tenant/w/:workspace`). */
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
        /** Project overview path. */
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

/**
 * Builds bottom rail links with crisp SVG icons for tenant and active project screens (100%
 * localized).
 */
function buildRailNavItems(
  locale: string,
  tenant: string,
  workspace: string,
  project: string,
  currentPath: string
): readonly ITianshuRailNavItem[] {
  /** Encoded tenant route prefix. */
  const tPrefix = tenant !== '' ? `/t/${encodeURIComponent(tenant)}` : ''
  /** Accumulated nav items. */
  const items: ITianshuRailNavItem[] = []
  if (tPrefix !== '' && workspace !== '' && project !== '') {
    /** Encoded project route prefix. */
    const pPrefix = `${tPrefix}/w/${encodeURIComponent(workspace)}/p/${encodeURIComponent(project)}`
    items.push(
      {
        id: 'materials',
        label: tConsole(locale, 'nav.materials'),
        icon: <RailSvgIcon kind="layers" />,
        href: `${pPrefix}/materials`,
        active: currentPath === `${pPrefix}/materials`,
        onClick: makeSpaClick(`${pPrefix}/materials`)
      },
      {
        id: 'builds',
        label: tConsole(locale, 'nav.builds'),
        icon: <RailSvgIcon kind="grid" />,
        href: `${pPrefix}/builds`,
        active: currentPath === `${pPrefix}/builds`,
        onClick: makeSpaClick(`${pPrefix}/builds`)
      },
      {
        id: 'history',
        label: tConsole(locale, 'nav.history'),
        icon: <RailSvgIcon kind="log" />,
        href: `${pPrefix}/history`,
        active: currentPath === `${pPrefix}/history`,
        onClick: makeSpaClick(`${pPrefix}/history`)
      },
      {
        id: 'data',
        label: tConsole(locale, 'nav.data'),
        icon: <RailSvgIcon kind="grid" />,
        href: `${pPrefix}/data`,
        active: currentPath === `${pPrefix}/data`,
        onClick: makeSpaClick(`${pPrefix}/data`)
      },
      {
        id: 'assets',
        label: tConsole(locale, 'nav.assets'),
        icon: <RailSvgIcon kind="layers" />,
        href: `${pPrefix}/assets`,
        active: currentPath === `${pPrefix}/assets`,
        onClick: makeSpaClick(`${pPrefix}/assets`)
      }
    )
  }
  if (tPrefix !== '') {
    items.push(
      {
        id: 'members',
        label: tConsole(locale, 'nav.members'),
        icon: <RailSvgIcon kind="users" />,
        href: `${tPrefix}/members`,
        active: currentPath === `${tPrefix}/members`,
        onClick: makeSpaClick(`${tPrefix}/members`)
      },
      {
        id: 'presets',
        label: tConsole(locale, 'nav.presets'),
        icon: <RailSvgIcon kind="layers" />,
        href: `${tPrefix}/presets`,
        active: currentPath === `${tPrefix}/presets`,
        onClick: makeSpaClick(`${tPrefix}/presets`)
      },
      {
        id: 'audit',
        label: tConsole(locale, 'nav.audit'),
        icon: <RailSvgIcon kind="log" />,
        href: `${tPrefix}/audit`,
        active: currentPath === `${tPrefix}/audit`,
        onClick: makeSpaClick(`${tPrefix}/audit`)
      },
      {
        id: 'tenant-settings',
        label: tConsole(locale, 'nav.tenantSettings'),
        icon: <RailSvgIcon kind="gear" />,
        href: `${tPrefix}/settings`,
        active: currentPath === `${tPrefix}/settings`,
        onClick: makeSpaClick(`${tPrefix}/settings`)
      }
    )
  }
  return items
}

/** Builds connected-point header breadcrumbs using human names (never raw tenant ID). */
function buildHeaderCrumbs(
  tenantName: string,
  tenant: string,
  workspaceTitle: string,
  workspace: string,
  projectTitle: string,
  project: string
): readonly ITianshuCrumb[] {
  /** Encoded tenant route prefix. */
  const tHref = tenant !== '' ? `/t/${encodeURIComponent(tenant)}` : '/'
  /** Breadcrumb segments. */
  const crumbs: ITianshuCrumb[] = [
    {
      id: 'tenant',
      label: tenantName,
      href: tHref,
      current: workspace === '' && project === '',
      onClick: makeSpaClick(tHref)
    }
  ]
  if (workspace !== '') {
    const wHref = `${tHref}/w/${encodeURIComponent(workspace)}`
    crumbs.push({
      id: 'workspace',
      label: workspaceTitle,
      href: wHref,
      current: project === '',
      onClick: makeSpaClick(wHref)
    })
  }
  if (project !== '') {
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

/**
 * Normative 天枢 pivot console shell using shared `TianshuAppShell`, `TianshuRailTree`, and
 * `TianshuHeaderBar`.
 */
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
  /** Current browser pathname for `aria-current="page"`. */
  const currentPath = typeof globalThis.location === 'object' ? globalThis.location.pathname : '/'
  /** User menu open state. */
  const [menuOpen, setMenuOpen] = useState(false)
  /** Tenant switcher popover open state. */
  const [tenantMenuOpen, setTenantMenuOpen] = useState(false)
  /** Command palette open state (`Ctrl/⌘+K`). */
  const [paletteOpen, setPaletteOpen] = useState(false)
  /** Command palette filter query. */
  const [paletteQuery, setPaletteQuery] = useState('')

  useEffect(() => {
    applyThemeMode(theme)
  }, [theme])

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

  /** Decoded `catalog.me` payload with user profile and tenants list. */
  const me = parseMePayload(props.me)
  /** Resolved human user display name (never raw ID). */
  const userName =
    props.displayName ||
    me.userDisplayName ||
    props.email ||
    me.userEmail ||
    tConsole(locale, 'user.menu')
  /** Resolved active tenant record if found in `catalog.me`. */
  const matchedTenant = me.tenants.find((t) => t.id === tenant)
  /** Localized human tenant name (never raw ID or wrong-locale default). */
  const tenantName = formatTenantName(matchedTenant, tenant, userName, locale)
  /** Localized tenant kind subtitle. */
  const tenantMeta = tConsole(
    locale,
    matchedTenant?.kind === 'team' ? 'tenant.teamKind' : 'tenant.personalKind'
  )
  /** Parsed workspaces & projects for the rail tree. */
  const workspaces = parseWorkspaces(props.workspaces)
  const projects = parseProjects(props.projects)
  /** Human workspace and project titles for header breadcrumbs. */
  const workspaceTitle = workspaces.find((w) => w.id === workspace)?.title ?? workspace
  const projectTitle = projects.find((p) => p.id === project)?.title ?? project
  /** Rail workspace tree entries. */
  const railWorkspaces = buildRailWorkspaces(tenant, workspace, project, workspaces, projects)
  /** Bottom rail nav items. */
  const railNavItems = buildRailNavItems(locale, tenant, workspace, project, currentPath)
  /** Connected-point header breadcrumbs. */
  const crumbs = buildHeaderCrumbs(
    tenantName,
    tenant,
    workspaceTitle,
    workspace,
    projectTitle,
    project
  )
  /** Flat list of command palette destinations. */
  const paletteAll: INavItem[] = [
    ...(tenant !== '' ? [{ path: `/t/${encodeURIComponent(tenant)}`, label: tenantName }] : []),
    ...railNavItems
      .filter(
        (item): item is ITianshuRailNavItem & { readonly href: string } =>
          typeof item.href === 'string'
      )
      .map((item) => ({ path: item.href, label: item.label })),
    { path: '/me', label: tConsole(locale, 'nav.profile') }
  ]
  /** Filtered command palette results. */
  const paletteItems = filterNavItems(paletteAll, paletteQuery)
  /** Next theme toggled by the quick header button. */
  const quickNextTheme: ConsoleThemeMode = theme === 'light' ? 'dark' : 'light'
  /** Next locale toggled by the quick header button. */
  const quickNextLocale: ConsoleLocale = locale === 'zh' ? 'en' : 'zh'
  /** Effective user ID for preference persistence. */
  const effectiveUserId = props.userId || me.userId
  /** User avatar initial. */
  const userInitial = (userName.trim().slice(0, 1) || 'U').toUpperCase()

  /** Fixed 248px pivot rail with tenant switcher popover (zero `.ts-btn-primary` in rail). */
  const railNode = (
    <div
      className="ts-tenant-menu"
      data-console-region="rail"
      data-testid="pivot-path"
      tabIndex={-1}
    >
      <TianshuRailTree
        brandTitle={tConsole(locale, 'app.title')}
        tenantName={tenantName}
        tenantMeta={tenantMeta}
        onTenantClick={() => setTenantMenuOpen(invertBoolean)}
        sectionLabel={tConsole(locale, 'nav.workspaces')}
        workspaces={railWorkspaces}
        emptyHint={<span>{tConsole(locale, 'common.empty')}</span>}
        navItems={railNavItems}
        ariaLabel={tConsole(locale, 'nav.railAria')}
      />
      {tenantMenuOpen && me.tenants.length > 0 ? (
        <div className="ts-tenant-popover" role="menu" data-testid="tenant-switcher-menu">
          {me.tenants.map((t) => {
            /** Human display name for this tenant option. */
            const label = formatTenantName(t, t.id, userName, locale)
            /** Target route for switching tenant. */
            const href = `/t/${encodeURIComponent(t.id)}`
            return (
              <a
                key={t.id}
                href={href}
                className="ts-palette-item"
                onClick={(e) => {
                  setTenantMenuOpen(false)
                  handleNavClick(e, href)
                }}
              >
                <span>{label}</span>
                <span className="ts-tag">
                  {tConsole(locale, t.kind === 'team' ? 'tenant.teamKind' : 'tenant.personalKind')}
                </span>
              </a>
            )
          })}
        </div>
      ) : null}
    </div>
  )

  /**
   * Sticky 56px header bar with connected-point crumbs, ⌘K search, quick theme/locale, and user
   * menu.
   */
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
            <div style={{ position: 'relative' }}>
              <button
                type="button"
                className="ts-avatar-btn"
                data-testid="user-menu-trigger"
                aria-label={tConsole(locale, 'user.menu')}
                aria-expanded={menuOpen}
                onClick={() => setMenuOpen(invertBoolean)}
              >
                {userInitial}
              </button>
              {menuOpen ? (
                <div className="ts-menu-popover" data-testid="user-menu" role="menu">
                  <div>
                    <div className="ts-menu-label">{tConsole(locale, 'user.theme')}</div>
                    <div className="ts-menu-row">
                      {(['light', 'dark', 'system'] as const).map((mode) => (
                        <button
                          key={mode}
                          type="button"
                          data-theme-option={mode}
                          data-variant={theme === mode ? 'default' : 'outline'}
                          onClick={() =>
                            applyAndSaveTheme(mode, effectiveUserId, props.onThemeChange)
                          }
                        >
                          {themeLabel(locale, mode)}
                        </button>
                      ))}
                    </div>
                  </div>
                  <div>
                    <div className="ts-menu-label">{tConsole(locale, 'user.locale')}</div>
                    <div className="ts-menu-row">
                      <button
                        type="button"
                        data-locale-option="zh"
                        data-variant={locale === 'zh' ? 'default' : 'outline'}
                        onClick={() =>
                          applyAndSaveLocale('zh', effectiveUserId, props.onLocaleChange)
                        }
                      >
                        {tConsole(locale, 'user.localeZh')}
                      </button>
                      <button
                        type="button"
                        data-locale-option="en"
                        data-variant={locale === 'en' ? 'default' : 'outline'}
                        onClick={() =>
                          applyAndSaveLocale('en', effectiveUserId, props.onLocaleChange)
                        }
                      >
                        {tConsole(locale, 'user.localeEn')}
                      </button>
                    </div>
                  </div>
                  <a
                    href="/me"
                    className="ts-palette-item"
                    onClick={(e) => {
                      setMenuOpen(false)
                      handleNavClick(e, '/me')
                    }}
                  >
                    {tConsole(locale, 'nav.profile')}
                  </a>
                  {props.onLogout !== undefined ? (
                    <button
                      type="button"
                      className="ts-btn ts-btn-ghost ts-btn-sm"
                      data-testid="logout-btn"
                      style={{ justifyContent: 'flex-start' }}
                      onClick={() => {
                        setMenuOpen(false)
                        props.onLogout?.()
                      }}
                    >
                      {tConsole(locale, 'profile.logoutBtn')}
                    </button>
                  ) : null}
                </div>
              ) : null}
            </div>
          </div>
        }
      />
    </div>
  )

  return (
    <div {...(props.attrs as object)} style={props.style} data-console-shell="true">
      <TianshuAppShell rail={railNode} header={headerNode}>
        <div data-console-region="main" tabIndex={-1} style={{ display: 'grid', gap: 'var(--s8)' }}>
          {props.errorMessage && props.errorMessage.length > 0 ? (
            <div
              className="ts-toast"
              role="alert"
              data-testid="console-error"
              style={{ borderLeftColor: 'var(--danger)', color: 'var(--danger)' }}
            >
              {props.errorMessage}
            </div>
          ) : null}
          {props.toast && props.toast.length > 0 ? (
            <div className="ts-toast" role="status" data-testid="console-toast">
              {props.toast}
            </div>
          ) : null}
          {props.children}
        </div>
      </TianshuAppShell>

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
