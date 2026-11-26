/**
 * 天枢 (Tianshu) console pivot shell (`console-shell`): fixed 240px left rail with connected-dots
 * tenant -> workspace -> project active path, clickable SPA navigation, Ctrl/⌘K command palette, F6
 * region focus cycling (zero debug buttons), and user menu with persisted theme & locale.
 */
import { useEffect, useState, type KeyboardEvent, type MouseEvent, type ReactNode } from 'react'
import { definePart, type IRootProps } from '@migaia/part-host'
import {
  applyThemeMode,
  navigateTo,
  saveLocalePreference,
  saveThemePreference,
  type ConsoleLocale,
  type ConsoleThemeMode
} from '../helpers/preferences.ts'
import { tConsole, type IConsoleMessageKey } from '../messages/console.ts'

/** One clickable navigation destination in the rail or command palette. */
type INavItem = {
  readonly path: string
  readonly label: string
  readonly group: string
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
  readonly onThemeChange?: (mode: ConsoleThemeMode) => void
  readonly onLocaleChange?: (locale: ConsoleLocale) => void
  readonly onLogout?: () => void
  readonly children?: ReactNode
} & IRootProps

/** Ordered region selectors cycled by the `F6` keyboard shortcut. */
const FOCUS_REGIONS = [
  '[data-console-region="rail"]',
  '[data-console-region="topbar"]',
  '[data-console-region="main"]'
] as const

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

/** Builds the deterministic list of navigation destinations for the active scope. */
function buildNavItems(
  locale: string,
  tenant: string,
  workspace: string,
  project: string
): readonly INavItem[] {
  /** Accumulated destinations in rail order. */
  const items: INavItem[] = []
  if (tenant !== '') {
    /** Encoded tenant route prefix. */
    const tPrefix = `/t/${encodeURIComponent(tenant)}`
    /** Tenant section label. */
    const tGroup = tConsole(locale, 'nav.tenants')
    items.push(
      { path: tPrefix, label: tConsole(locale, 'nav.tenants'), group: tGroup },
      { path: `${tPrefix}/members`, label: tConsole(locale, 'nav.members'), group: tGroup },
      { path: `${tPrefix}/presets`, label: tConsole(locale, 'nav.presets'), group: tGroup },
      { path: `${tPrefix}/audit`, label: tConsole(locale, 'nav.audit'), group: tGroup }
    )
    if (workspace !== '' && project !== '') {
      /** Encoded project route prefix. */
      const pPrefix = `${tPrefix}/w/${encodeURIComponent(workspace)}/p/${encodeURIComponent(project)}`
      /** Project section label. */
      const pGroup = tConsole(locale, 'nav.projects')
      items.push(
        { path: pPrefix, label: tConsole(locale, 'nav.projectHome'), group: pGroup },
        { path: `${pPrefix}/materials`, label: tConsole(locale, 'nav.materials'), group: pGroup },
        { path: `${pPrefix}/builds`, label: tConsole(locale, 'nav.builds'), group: pGroup },
        { path: `${pPrefix}/history`, label: tConsole(locale, 'nav.history'), group: pGroup },
        { path: `${pPrefix}/data`, label: tConsole(locale, 'nav.data'), group: pGroup },
        { path: `${pPrefix}/assets`, label: tConsole(locale, 'nav.assets'), group: pGroup }
      )
    }
  }
  items.push({
    path: '/me',
    label: tConsole(locale, 'nav.profile'),
    group: tConsole(locale, 'user.menu')
  })
  return items
}

/** Handles SPA anchor click without full browser reload. */
function handleNavClick(e: MouseEvent<HTMLAnchorElement>, path: string): void {
  if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return
  e.preventDefault()
  navigateTo(path)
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
    toast: 'string'
  },
  events: ['themeChange', 'localeChange', 'logout']
})

/** Controller managing global keyboard shortcuts (`Ctrl/⌘+K`, `F6`, `Escape`) for `ConsoleShell`. */
class ShellShortcutBinder {
  /** Setter toggling command palette open state. */
  readonly #setPaletteOpen: (updater: boolean | ((prev: boolean) => boolean)) => void
  /** Setter resetting command palette search text. */
  readonly #setPaletteQuery: (value: string) => void
  /** Setter closing the user menu. */
  readonly #setMenuOpen: (value: boolean) => void

  /** Creates a shortcut binder wired to shell state setters. */
  constructor(
    setPaletteOpen: (updater: boolean | ((prev: boolean) => boolean)) => void,
    setPaletteQuery: (value: string) => void,
    setMenuOpen: (value: boolean) => void
  ) {
    this.#setPaletteOpen = setPaletteOpen
    this.#setPaletteQuery = setPaletteQuery
    this.#setMenuOpen = setMenuOpen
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
    }
  }

  /** Attaches the listener to `window` and returns the cleanup disposer. */
  attach(): () => void {
    globalThis.window?.addEventListener('keydown', this.handleKeyDown)
    return () => globalThis.window?.removeEventListener('keydown', this.handleKeyDown)
  }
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

/** Pivot console shell with fixed left rail, command palette, and theme/locale user menu. */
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
  /** Command palette open state (`Ctrl/⌘+K`). */
  const [paletteOpen, setPaletteOpen] = useState(false)
  /** Command palette filter query. */
  const [paletteQuery, setPaletteQuery] = useState('')

  useEffect(() => {
    applyThemeMode(theme)
  }, [theme])

  useEffect(
    () => new ShellShortcutBinder(setPaletteOpen, setPaletteQuery, setMenuOpen).attach(),
    []
  )

  /** All reachable destinations for the current scope. */
  const navItems = buildNavItems(locale, tenant, workspace, project)
  /** Filtered command palette results. */
  const paletteItems = filterNavItems(navItems, paletteQuery)
  /** Tenant route link. */
  const tenantHref = tenant !== '' ? `/t/${encodeURIComponent(tenant)}` : '/login'
  /** Project route link when workspace and project are present. */
  const projectHref =
    tenant !== '' && workspace !== '' && project !== ''
      ? `/t/${encodeURIComponent(tenant)}/w/${encodeURIComponent(workspace)}/p/${encodeURIComponent(project)}`
      : tenantHref

  return (
    <div
      {...(props.attrs as object)}
      style={props.style}
      className="ts-shell"
      data-console-shell="true"
    >
      <aside
        className="ts-rail"
        data-console-region="rail"
        tabIndex={-1}
        aria-label={tConsole(locale, 'app.title')}
      >
        <a href={tenantHref} className="ts-brand" onClick={(e) => handleNavClick(e, tenantHref)}>
          <span>{tConsole(locale, 'app.title')}</span>
        </a>

        {tenant !== '' ? (
          <nav className="ts-path" aria-label="Scope path" data-testid="pivot-path">
            <a
              href={tenantHref}
              className="ts-path-item"
              data-active={workspace === '' ? 'true' : 'false'}
              onClick={(e) => handleNavClick(e, tenantHref)}
            >
              <span className="ts-path-dot" />
              <span className="t-mono">{tenant}</span>
            </a>
            {workspace !== '' ? (
              <>
                <span className="ts-path-connector" aria-hidden="true" />
                <a
                  href={projectHref}
                  className="ts-path-item"
                  data-active={project === '' ? 'true' : 'false'}
                  onClick={(e) => handleNavClick(e, projectHref)}
                >
                  <span className="ts-path-dot" />
                  <span className="t-mono">{workspace}</span>
                </a>
              </>
            ) : null}
            {project !== '' ? (
              <>
                <span className="ts-path-connector" aria-hidden="true" />
                <a
                  href={projectHref}
                  className="ts-path-item"
                  data-active="true"
                  onClick={(e) => handleNavClick(e, projectHref)}
                >
                  <span className="ts-path-dot" />
                  <span className="t-mono">{project}</span>
                </a>
              </>
            ) : null}
          </nav>
        ) : null}

        <nav className="ts-nav-group" aria-label={tConsole(locale, 'nav.tenants')}>
          {navItems.map((item) => (
            <a
              key={item.path}
              href={item.path}
              className="ts-nav-link"
              aria-current={currentPath === item.path ? 'page' : undefined}
              onClick={(e) => handleNavClick(e, item.path)}
            >
              <span>{item.label}</span>
            </a>
          ))}
        </nav>
      </aside>

      <div className="ts-main-col">
        <header className="ts-topbar" data-console-region="topbar" tabIndex={-1}>
          <div className="t-mono" style={{ fontSize: '12px', color: 'var(--muted-foreground)' }}>
            {[tenant, workspace, project].filter((s) => s.length > 0).join(' / ') ||
              tConsole(locale, 'app.title')}
          </div>

          <div className="ts-topbar-actions">
            <button
              type="button"
              data-testid="command-palette-trigger"
              onClick={() => {
                setPaletteOpen(true)
                setPaletteQuery('')
              }}
            >
              <span>{tConsole(locale, 'nav.commandPalette')}</span>
              <kbd className="t-mono" style={{ fontSize: '11px', opacity: 0.7 }}>
                ⌘K
              </kbd>
            </button>

            <div style={{ position: 'relative' }}>
              <button
                type="button"
                data-testid="user-menu-trigger"
                aria-expanded={menuOpen}
                onClick={() => setMenuOpen((o) => !o)}
              >
                {props.displayName || props.email || tConsole(locale, 'user.menu')}
              </button>

              {menuOpen ? (
                <div className="ts-menu-popover" data-testid="user-menu" role="menu">
                  <div>
                    <div className="ts-nav-label">{tConsole(locale, 'user.theme')}</div>
                    <div style={{ display: 'flex', gap: '4px' }}>
                      {(['light', 'dark', 'system'] as const).map((mode) => (
                        <button
                          key={mode}
                          type="button"
                          data-theme-option={mode}
                          data-variant={theme === mode ? 'default' : 'outline'}
                          style={{ flex: 1, height: '28px', fontSize: '12px', padding: '0 6px' }}
                          onClick={() =>
                            applyAndSaveTheme(mode, props.userId ?? '', props.onThemeChange)
                          }
                        >
                          {themeLabel(locale, mode)}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div>
                    <div className="ts-nav-label">{tConsole(locale, 'user.locale')}</div>
                    <div style={{ display: 'flex', gap: '4px' }}>
                      <button
                        type="button"
                        data-locale-option="zh"
                        data-variant={locale === 'zh' ? 'default' : 'outline'}
                        style={{ flex: 1, height: '28px', fontSize: '12px' }}
                        onClick={() =>
                          applyAndSaveLocale('zh', props.userId ?? '', props.onLocaleChange)
                        }
                      >
                        {tConsole(locale, 'user.localeZh')}
                      </button>
                      <button
                        type="button"
                        data-locale-option="en"
                        data-variant={locale === 'en' ? 'default' : 'outline'}
                        style={{ flex: 1, height: '28px', fontSize: '12px' }}
                        onClick={() =>
                          applyAndSaveLocale('en', props.userId ?? '', props.onLocaleChange)
                        }
                      >
                        {tConsole(locale, 'user.localeEn')}
                      </button>
                    </div>
                  </div>

                  <a
                    href="/me"
                    className="ts-nav-link"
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
        </header>

        <main className="ts-content" data-console-region="main" tabIndex={-1}>
          {props.toast && props.toast.length > 0 ? (
            <div className="ts-toast" role="status" data-testid="console-toast">
              {props.toast}
            </div>
          ) : null}
          {props.children}
        </main>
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
              autoFocus
              value={paletteQuery}
              placeholder={tConsole(locale, 'nav.commandPlaceholder')}
              onChange={(e) => setPaletteQuery(e.target.value)}
              onKeyDown={(e) => handlePaletteEnter(e, paletteItems, setPaletteOpen)}
            />
            {paletteItems.length === 0 ? (
              <div style={{ padding: '8px', fontSize: '12px', color: 'var(--muted-foreground)' }}>
                {tConsole(locale, 'nav.noMatches')}
              </div>
            ) : (
              paletteItems.map((item) => (
                <a
                  key={item.path}
                  href={item.path}
                  className="ts-nav-link"
                  onClick={(e) => {
                    setPaletteOpen(false)
                    handleNavClick(e, item.path)
                  }}
                >
                  <span>{item.label}</span>
                  <span
                    className="t-mono"
                    style={{ fontSize: '11px', color: 'var(--muted-foreground)' }}
                  >
                    {item.path}
                  </span>
                </a>
              ))
            )}
          </div>
        </div>
      ) : null}
    </div>
  )
}
