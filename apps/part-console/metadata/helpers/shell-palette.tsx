/**
 * Declared helper unit (`defineHelper`): header utility bar (theme/locale/avatar menu) and ⌘K
 * command palette overlay extracted from `console-shell` so the shell stays under 150 lines.
 */
import { defineHelper } from '@migaia/part-host'
import {
  TianshuAvatarMenu,
  TianshuRailTree,
  TianshuTenantMenu,
  type ITianshuRailNavItem,
  type ITianshuRailWorkspace,
  type ITianshuSegmentOption,
  type ITianshuTenantMenuItem
} from '@migaia/part-plugin-shadcn'
import { tConsole } from '../messages/console.ts'
import { navigateTo, type ConsoleLocale, type ConsoleThemeMode } from './preferences.ts'
import {
  applyAndSaveLocale,
  applyAndSaveTheme,
  handleNavClick,
  handlePaletteEnter,
  invertBoolean,
  SHELL_STYLES,
  type INavItem
} from './shell-data.ts'

/** Props for `ConsoleHeaderUtilities`. */
export type IConsoleHeaderUtilitiesProps = {
  readonly locale: ConsoleLocale
  readonly theme: ConsoleThemeMode
  readonly effectiveUserId: string
  readonly userName: string
  readonly userEmail?: string
  readonly userInitial: string
  readonly menuOpen: boolean
  readonly setMenuOpen: (v: boolean | ((p: boolean) => boolean)) => void
  readonly setTenantMenuOpen: (v: boolean) => void
  readonly onThemeChange?: (mode: ConsoleThemeMode) => void
  readonly onLocaleChange?: (locale: ConsoleLocale) => void
  readonly onLogout?: () => void
}

/** Header right-side utility controls (quick theme/locale buttons + Avatar menu). */
export function ConsoleHeaderUtilities(props: IConsoleHeaderUtilitiesProps) {
  const { locale, theme, effectiveUserId } = props
  const quickNextTheme: ConsoleThemeMode = theme === 'light' ? 'dark' : 'light'
  const quickNextLocale: ConsoleLocale = locale === 'zh' ? 'en' : 'zh'
  const quickLocaleLabel =
    locale === 'zh' ? tConsole(locale, 'user.localeShortZh') : tConsole(locale, 'user.localeShortEn')
  const themeOptions: readonly ITianshuSegmentOption[] = [
    { id: 'light', label: tConsole(locale, 'user.themeLight') },
    { id: 'dark', label: tConsole(locale, 'user.themeDark') },
    { id: 'system', label: tConsole(locale, 'user.themeSystem') }
  ]
  const localeOptions: readonly ITianshuSegmentOption[] = [
    { id: 'zh', label: tConsole(locale, 'user.localeZh') },
    { id: 'en', label: tConsole(locale, 'user.localeEn') }
  ]
  return (
    <div style={SHELL_STYLES.headerUtils}>
      <button
        type="button"
        className="ts-icon-btn"
        data-testid="quick-theme-btn"
        aria-label={tConsole(locale, 'user.theme')}
        onClick={() => applyAndSaveTheme(quickNextTheme, effectiveUserId, props.onThemeChange)}
      >
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8z" />
        </svg>
      </button>
      <button
        type="button"
        className="ts-icon-btn"
        data-testid="quick-locale-btn"
        aria-label={tConsole(locale, 'user.locale')}
        onClick={() => applyAndSaveLocale(quickNextLocale, effectiveUserId, props.onLocaleChange)}
      >
        <span style={{ fontSize: '12px', fontWeight: 500 }}>{quickLocaleLabel}</span>
      </button>
      <div style={SHELL_STYLES.anchor}>
        <button
          type="button"
          style={SHELL_STYLES.avatarBtn}
          data-testid="user-menu-trigger"
          aria-haspopup="menu"
          aria-expanded={props.menuOpen}
          aria-label={tConsole(locale, 'user.menu')}
          onClick={() => { props.setTenantMenuOpen(false); props.setMenuOpen(invertBoolean) }}
        >
          {props.userInitial}
        </button>
        <div style={SHELL_STYLES.avatarPopover} data-testid="user-menu">
          <TianshuAvatarMenu
            open={props.menuOpen}
            onClose={() => props.setMenuOpen(false)}
            userName={props.userName}
            userEmail={props.userEmail}
            themeLabel={tConsole(locale, 'user.theme')}
            themeOptions={themeOptions}
            themeValue={theme}
            onThemeChange={(id) => applyAndSaveTheme(id as ConsoleThemeMode, effectiveUserId, props.onThemeChange)}
            localeLabel={tConsole(locale, 'user.locale')}
            localeOptions={localeOptions}
            localeValue={locale}
            onLocaleChange={(id) => applyAndSaveLocale(id as ConsoleLocale, effectiveUserId, props.onLocaleChange)}
            profileLabel={tConsole(locale, 'nav.profile')}
            onProfileClick={() => navigateTo('/me')}
            signOutLabel={tConsole(locale, 'auth.logoutBtn')}
            onSignOut={() => props.onLogout?.()}
          />
        </div>
      </div>
    </div>
  )
}

/** Command palette overlay (`Ctrl/⌘+K`) rendered by `ConsoleShell`. */
export function ConsoleCommandPalette(props: {
  readonly open: boolean
  readonly locale: ConsoleLocale
  readonly query: string
  readonly items: readonly INavItem[]
  readonly setQuery: (q: string) => void
  readonly setOpen: (open: boolean) => void
}) {
  if (!props.open) return null
  return (
    <div style={SHELL_STYLES.paletteBackdrop} data-testid="command-palette" onClick={() => props.setOpen(false)}>
      <div style={SHELL_STYLES.paletteDialog} onClick={(e) => e.stopPropagation()}>
        <input
          type="text"
          className="ts-input"
          autoFocus
          value={props.query}
          placeholder={tConsole(props.locale, 'nav.commandPlaceholder')}
          onChange={(e) => props.setQuery(e.target.value)}
          onKeyDown={(e) => handlePaletteEnter(e, props.items, props.setOpen)}
        />
        {props.items.length === 0 ? (
          <div className="ts-faint" style={{ padding: 'var(--s2)', fontSize: '13px' }}>{tConsole(props.locale, 'nav.noMatches')}</div>
        ) : (
          props.items.map((item) => (
            <a key={item.path} href={item.path} style={SHELL_STYLES.paletteItem} onClick={(e) => { props.setOpen(false); handleNavClick(e, item.path) }}>
              <span>{item.label}</span>
              <span className="ts-mono">{item.path}</span>
            </a>
          ))
        )}
      </div>
    </div>
  )
}

/** Fixed 248px rail + Tenant Switcher popover extracted from `console-shell`. */
export function ConsoleShellRail(props: {
  readonly locale: ConsoleLocale
  readonly tenant: string
  readonly tenantName: string
  readonly tenantMeta: string
  readonly tenantMenuOpen: boolean
  readonly setMenuOpen: (v: boolean) => void
  readonly setTenantMenuOpen: (v: boolean | ((p: boolean) => boolean)) => void
  readonly railWorkspaces: readonly ITianshuRailWorkspace[]
  readonly tenantMenuItems: readonly ITianshuTenantMenuItem[]
  readonly tenantPages: readonly ITianshuRailNavItem[]
}) {
  return (
    <div style={SHELL_STYLES.anchor} data-console-region="rail" data-testid="pivot-path" tabIndex={-1}>
      <TianshuRailTree
        brandTitle={tConsole(props.locale, 'app.title')}
        tenantName={props.tenantName}
        tenantMeta={props.tenantMeta}
        tenantMenuOpen={props.tenantMenuOpen}
        onTenantClick={() => { props.setMenuOpen(false); props.setTenantMenuOpen(invertBoolean) }}
        sectionLabel={tConsole(props.locale, 'nav.workspaces')}
        workspaces={props.railWorkspaces}
        emptyHint={<span>{tConsole(props.locale, 'common.empty')}</span>}
        ariaLabel={tConsole(props.locale, 'nav.railAria')}
      />
      <div style={SHELL_STYLES.tenantPopover} data-testid="tenant-switcher-menu">
        <TianshuTenantMenu
          open={props.tenantMenuOpen}
          onClose={() => props.setTenantMenuOpen(false)}
          switchSectionLabel={tConsole(props.locale, 'tenant.switchLabel')}
          tenants={props.tenantMenuItems}
          createTenantLabel={tConsole(props.locale, 'tenant.createBtn')}
          onCreateTenant={() => { if (props.tenant !== '') navigateTo(`/t/${encodeURIComponent(props.tenant)}/settings`) }}
          currentTenantLabel={props.tenantName}
          tenantPages={props.tenantPages}
        />
      </div>
    </div>
  )
}

export default defineHelper({})
