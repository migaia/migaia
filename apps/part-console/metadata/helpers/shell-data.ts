/**
 * Declared helper unit (`defineHelper`): pure data projection, keyboard shortcut binder, and
 * token-based popover styles for `console-shell` so the shell part stays under 150 lines with
 * zero hand CSS and zero string-matching heuristics on personal tenant names.
 */
import type { CSSProperties, KeyboardEvent, MouseEvent } from 'react'
import { defineHelper } from '@migaia/part-host'
import type {
  ITianshuCrumb,
  ITianshuRailNavItem,
  ITianshuRailWorkspace,
  ITianshuTenantMenuItem
} from '@migaia/part-plugin-shadcn'
import { formatMessage } from '@migaia/part-runtime'
import { tConsole } from '../messages/console.ts'
import {
  navigateTo,
  saveLocalePreference,
  saveThemePreference,
  type ConsoleLocale,
  type ConsoleThemeMode
} from './preferences.ts'

/** Normalized tenant entry extracted from `catalog.me`. */
export type ITenantSummary = {
  readonly id: string
  readonly name: string
  readonly kind: string
  readonly role?: string
  readonly isDefaultPersonal: boolean
}

/** Normalized workspace entry extracted from `catalog.workspaces`. */
export type IWorkspaceSummary = {
  readonly id: string
  readonly title: string
}

/** Normalized project entry extracted from `catalog.projects`. */
export type IProjectSummary = {
  readonly id: string
  readonly title: string
  readonly workspace?: string
}

/** One clickable destination in the ⌘K command palette. */
export type INavItem = {
  readonly path: string
  readonly label: string
}

/** Shared token styles replacing legacy `console.css` popover/palette/avatar rules. */
export const SHELL_STYLES: Readonly<Record<string, CSSProperties>> = {
  anchor: { position: 'relative' },
  tenantPopover: { position: 'fixed', left: '12px', top: '122px', zIndex: 45 },
  avatarPopover: { position: 'absolute', right: 0, top: 'calc(100% + var(--s2))', zIndex: 45 },
  headerUtils: { display: 'flex', alignItems: 'center', gap: 'var(--s2)' },
  avatarBtn: {
    width: '32px',
    height: '32px',
    borderRadius: 'var(--r-pill)',
    border: '1px solid var(--line-soft)',
    background: 'var(--accent-soft)',
    color: 'var(--accent)',
    fontWeight: 600,
    fontSize: '13px',
    display: 'grid',
    placeItems: 'center',
    cursor: 'pointer'
  },
  paletteBackdrop: {
    position: 'fixed',
    inset: 0,
    zIndex: 50,
    display: 'flex',
    alignItems: 'flex-start',
    justifyContent: 'center',
    paddingTop: '14vh',
    background: 'color-mix(in oklch, var(--bg) 72%, transparent)'
  },
  paletteDialog: {
    width: '100%',
    maxWidth: '520px',
    padding: 'var(--s4)',
    border: '1px solid var(--line)',
    borderRadius: 'var(--r-panel)',
    background: 'var(--surface)',
    color: 'var(--text)',
    boxShadow: 'var(--shadow-pop)',
    display: 'grid',
    gap: 'var(--s3)'
  },
  paletteItem: {
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'space-between',
    minHeight: '36px',
    padding: '0 var(--s3)',
    borderRadius: 'var(--r-ctl)',
    color: 'var(--text-2)',
    textDecoration: 'none',
    fontSize: '13px'
  }
}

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
  globalThis.document.querySelector<HTMLElement>(FOCUS_REGIONS[nextIndex])?.focus()
}

/** Extracts user profile and accessible tenant list from a `catalog.me` response. */
export function parseMePayload(raw: unknown): {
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
  const userDisplayName = typeof user?.displayName === 'string' ? user.displayName : ''
  const tenants: ITenantSummary[] = []
  for (const item of rawTenants) {
    const id = typeof item.id === 'string' ? item.id : ''
    if (id === '') continue
    const name = typeof item.name === 'string' ? item.name.trim() : ''
    const kind = typeof item.kind === 'string' ? item.kind : 'personal'
    const role = typeof item.role === 'string' ? item.role : undefined
    const explicitDefault = item.defaultName === true || item.isDefaultPersonal === true
    const isPersonal = kind !== 'team'
    const isDefaultPersonal =
      isPersonal &&
      (explicitDefault ||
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

/** Formats a tenant's human display name in the active locale without string-suffix heuristics. */
export function formatTenantName(
  matched: ITenantSummary | undefined,
  tenantId: string,
  userName: string,
  locale: string
): string {
  const rawName = matched?.name ?? ''
  if (rawName === 'Demo' || tenantId === 'demo') return tConsole(locale, 'tenant.demoLabel')
  if (matched !== undefined && !matched.isDefaultPersonal && rawName !== '' && rawName !== tenantId) {
    return rawName
  }
  if (userName !== '' && userName !== tConsole(locale, 'user.menu')) {
    return formatMessage(tConsole(locale, 'tenant.personalWorkspace'), { name: userName })
  }
  return tConsole(locale, 'tenant.personalKind')
}

/** Extracts workspace summaries from `catalog.workspaces`. */
export function parseWorkspaces(raw: unknown): readonly IWorkspaceSummary[] {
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
export function parseProjects(raw: unknown): readonly IProjectSummary[] {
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
export function handleNavClick(e: MouseEvent<HTMLElement>, path: string): void {
  if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return
  e.preventDefault()
  navigateTo(path)
}

/** Creates an SPA click handler compatible with `() => void` slots on shared `Tianshu*` items. */
export function makeSpaClick(path: string): () => void {
  return ((event?: MouseEvent<HTMLElement>) => {
    if (event !== undefined) handleNavClick(event, path)
    else navigateTo(path)
  }) as () => void
}

/** Filters command palette items by case-insensitive substring match in O(n). */
export function filterNavItems(items: readonly INavItem[], query: string): readonly INavItem[] {
  const q = query.trim().toLowerCase()
  if (q === '') return items
  return items.filter(
    (item) => item.label.toLowerCase().includes(q) || item.path.toLowerCase().includes(q)
  )
}

/** Inverts a boolean state flag. */
export function invertBoolean(value: boolean): boolean {
  return !value
}

/** Persists and emits a theme mode selection. */
export function applyAndSaveTheme(
  mode: ConsoleThemeMode,
  userId: string,
  onThemeChange?: (mode: ConsoleThemeMode) => void
): void {
  saveThemePreference(mode, userId)
  onThemeChange?.(mode)
}

/** Persists and emits a UI locale selection. */
export function applyAndSaveLocale(
  next: ConsoleLocale,
  userId: string,
  onLocaleChange?: (locale: ConsoleLocale) => void
): void {
  saveLocalePreference(next, userId)
  onLocaleChange?.(next)
}

/** Navigates to the first matching command palette item when Enter is pressed. */
export function handlePaletteEnter(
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
export class ShellShortcutBinder {
  readonly #setPaletteOpen: (updater: boolean | ((prev: boolean) => boolean)) => void
  readonly #setPaletteQuery: (value: string) => void
  readonly #setMenuOpen: (value: boolean) => void
  readonly #setTenantMenuOpen: (value: boolean) => void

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

  attach(): () => void {
    globalThis.window?.addEventListener('keydown', this.handleKeyDown)
    return () => globalThis.window?.removeEventListener('keydown', this.handleKeyDown)
  }
}

/** Builds the rail workspace -> project tree for `TianshuRailTree`. */
export function buildRailWorkspaces(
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
export function buildTenantMenuPages(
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

/** Builds tenant switcher items for `TianshuTenantMenu`. */
export function buildTenantMenuItems(
  tenants: readonly ITenantSummary[],
  activeTenant: string,
  userName: string,
  locale: string
): readonly ITianshuTenantMenuItem[] {
  return tenants.map((t) => {
    const isDemo = t.name === 'Demo' || t.id === 'demo' || t.role === 'viewer'
    return {
      id: t.id,
      name: formatTenantName(t, t.id, userName, locale),
      active: t.id === activeTenant,
      readOnly: isDemo,
      readOnlyLabel: isDemo ? tConsole(locale, 'tenant.readOnlyTag') : undefined,
      onSelect: () => navigateTo(`/t/${encodeURIComponent(t.id)}`)
    }
  })
}

/** Resolves the current tenant-level page label for the lit last breadcrumb segment. */
function resolveTenantLeafPageLabel(
  currentPath: string,
  locale: string
): { readonly id: string; readonly label: string } | undefined {
  if (currentPath.endsWith('/members')) return { id: 'members', label: tConsole(locale, 'nav.members') }
  if (currentPath.endsWith('/presets')) return { id: 'presets', label: tConsole(locale, 'nav.presets') }
  if (currentPath.endsWith('/audit')) return { id: 'audit', label: tConsole(locale, 'nav.audit') }
  if (currentPath.endsWith('/settings')) {
    return { id: 'settings', label: tConsole(locale, 'nav.tenantSettings') }
  }
  if (currentPath === '/me') return { id: 'profile', label: tConsole(locale, 'nav.profile') }
  return undefined
}

/** Builds connected-point header breadcrumbs using human names and lit current page. */
export function buildHeaderCrumbs(
  tenantName: string,
  tenant: string,
  workspaceTitle: string,
  workspace: string,
  projectTitle: string,
  project: string,
  currentPath: string,
  locale: string
): readonly ITianshuCrumb[] {
  const crumbs: ITianshuCrumb[] = []
  const tHref = tenant !== '' ? `/t/${encodeURIComponent(tenant)}` : ''
  const leaf = workspace === '' && project === '' ? resolveTenantLeafPageLabel(currentPath, locale) : undefined
  if (tenant !== '') {
    crumbs.push({
      id: 'tenant',
      label: tenantName,
      href: tHref,
      current: workspace === '' && project === '' && leaf === undefined,
      onClick: makeSpaClick(tHref)
    })
  }
  if (leaf !== undefined) {
    crumbs.push({ id: leaf.id, label: leaf.label, current: true })
    return crumbs
  }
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

/** Projects all derived shell view-model fields for `ConsoleShell`. */
export function deriveShellModel(opts: {
  readonly tenant: string
  readonly workspace: string
  readonly project: string
  readonly userId?: string
  readonly displayName?: string
  readonly email?: string
  readonly me?: unknown
  readonly workspaces?: unknown
  readonly projects?: unknown
  readonly currentPath: string
  readonly locale: ConsoleLocale
}) {
  const me = parseMePayload(opts.me)
  const userName = opts.displayName || me.userDisplayName || opts.email || me.userEmail || tConsole(opts.locale, 'user.menu')
  const matched = me.tenants.find((t) => t.id === opts.tenant)
  const tenantName = formatTenantName(matched, opts.tenant, userName, opts.locale)
  const isDemo = matched?.name === 'Demo' || opts.tenant === 'demo' || matched?.role === 'viewer'
  const tenantMeta = isDemo
    ? tConsole(opts.locale, 'tenant.readOnlyTag')
    : matched?.kind === 'team'
      ? tConsole(opts.locale, 'tenant.teamKind')
      : tConsole(opts.locale, 'tenant.personalKind')
  const workspaces = parseWorkspaces(opts.workspaces)
  const projects = parseProjects(opts.projects)
  const railWorkspaces = buildRailWorkspaces(opts.tenant, opts.workspace, opts.project, workspaces, projects)
  const tenantPages = buildTenantMenuPages(opts.locale, opts.tenant, opts.currentPath)
  const tenantMenuItems = buildTenantMenuItems(me.tenants, opts.tenant, userName, opts.locale)
  const wsTitle = workspaces.find((w) => w.id === opts.workspace)?.title ?? opts.workspace
  const projTitle = projects.find((p) => p.id === opts.project)?.title ?? opts.project
  const crumbs = buildHeaderCrumbs(tenantName, opts.tenant, wsTitle, opts.workspace, projTitle, opts.project, opts.currentPath, opts.locale)
  const paletteAll: INavItem[] = [
    ...(opts.tenant !== '' ? [{ path: `/t/${encodeURIComponent(opts.tenant)}`, label: tenantName }] : []),
    ...tenantPages
      .filter((item): item is ITianshuRailNavItem & { readonly href: string } => typeof item.href === 'string')
      .map((item) => ({ path: item.href, label: item.label })),
    { path: '/me', label: tConsole(opts.locale, 'nav.profile') }
  ]
  return {
    effectiveUserId: opts.userId || me.userId,
    userName,
    userEmail: opts.email || me.userEmail || undefined,
    userInitial: (userName.trim().slice(0, 1) || 'U').toUpperCase(),
    tenantName,
    tenantMeta,
    railWorkspaces,
    tenantPages,
    tenantMenuItems,
    crumbs,
    paletteAll
  }
}

export default defineHelper({})
