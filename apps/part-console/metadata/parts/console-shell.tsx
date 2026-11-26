/** Normative 天枢 console pivot shell (`console-shell`). */
import { useEffect, useState, type ReactNode } from 'react'
import { definePart, type IRootProps } from '@migaia/part-host'
import {
  TianshuAlert,
  TianshuAppShell,
  TianshuHeaderBar,
  TianshuToastStack,
  type ITianshuToastItem
} from '@migaia/part-plugin-shadcn'
import { applyThemeMode, type ConsoleLocale, type ConsoleThemeMode } from '../helpers/preferences.ts'
import { deriveShellModel, filterNavItems, ShellShortcutBinder } from '../helpers/shell-data.ts'
import { ConsoleCommandPalette, ConsoleHeaderUtilities, ConsoleShellRail } from '../helpers/shell-palette.tsx'
import { tConsole } from '../messages/console.ts'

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

export default definePart({
  component: 'ConsoleShell',
  container: true,
  props: {
    tenant: 'string', workspace: 'string', project: 'string', userId: 'string',
    displayName: 'string', email: 'string', locale: 'string', theme: 'string',
    toast: 'string', errorMessage: 'string', me: 'object', workspaces: 'array', projects: 'array'
  },
  events: ['themeChange', 'localeChange', 'logout'],
  eventPayloads: {
    themeChange: { type: 'enum', options: ['light', 'dark', 'system'] },
    localeChange: { type: 'enum', options: ['zh', 'en'] },
    logout: { type: 'shape', fields: {} }
  }
})

/** Normative 天枢 pivot console shell with Tenant Menu, Avatar Menu, and transient Toast Stack. */
export function ConsoleShell(props: IConsoleShellProps) {
  const locale: ConsoleLocale = props.locale === 'en' ? 'en' : 'zh'
  const theme: ConsoleThemeMode = props.theme === 'light' || props.theme === 'system' ? props.theme : 'dark'
  const tenant = props.tenant ?? ''
  const currentPath = typeof globalThis.location === 'object' ? globalThis.location.pathname : '/'
  const [menuOpen, setMenuOpen] = useState(false)
  const [tenantMenuOpen, setTenantMenuOpen] = useState(false)
  const [paletteOpen, setPaletteOpen] = useState(false)
  const [paletteQuery, setPaletteQuery] = useState('')
  const [dismissedToast, setDismissedToast] = useState('')
  useEffect(() => { applyThemeMode(theme) }, [theme])
  useEffect(() => setDismissedToast(''), [props.toast])
  useEffect(() => new ShellShortcutBinder(setPaletteOpen, setPaletteQuery, setMenuOpen, setTenantMenuOpen).attach(), [])

  const vm = deriveShellModel({
    tenant, workspace: props.workspace ?? '', project: props.project ?? '',
    userId: props.userId, displayName: props.displayName, email: props.email,
    me: props.me, workspaces: props.workspaces, projects: props.projects, currentPath, locale
  })
  const activeToasts: readonly ITianshuToastItem[] =
    props.toast && props.toast.length > 0 && props.toast !== dismissedToast
      ? [{ id: props.toast, message: props.toast, tone: 'ok', durationMs: 3500 }]
      : []

  return (
    <div {...(props.attrs as object)} style={props.style} data-console-shell="true">
      <TianshuAppShell
        rail={
          <ConsoleShellRail
            locale={locale} tenant={tenant} tenantName={vm.tenantName} tenantMeta={vm.tenantMeta}
            tenantMenuOpen={tenantMenuOpen} setMenuOpen={setMenuOpen} setTenantMenuOpen={setTenantMenuOpen}
            railWorkspaces={vm.railWorkspaces} tenantMenuItems={vm.tenantMenuItems} tenantPages={vm.tenantPages}
          />
        }
        header={
          <div data-console-region="topbar" tabIndex={-1}>
            <TianshuHeaderBar
              crumbs={vm.crumbs}
              crumbsAriaLabel={tConsole(locale, 'nav.breadcrumbAria')}
              searchPlaceholder={tConsole(locale, 'nav.commandPlaceholder')}
              onSearchClick={() => { setPaletteQuery(''); setPaletteOpen(true) }}
              rightSlot={
                <ConsoleHeaderUtilities
                  locale={locale} theme={theme} effectiveUserId={vm.effectiveUserId}
                  userName={vm.userName} userEmail={vm.userEmail} userInitial={vm.userInitial}
                  menuOpen={menuOpen} setMenuOpen={setMenuOpen} setTenantMenuOpen={setTenantMenuOpen}
                  onThemeChange={props.onThemeChange} onLocaleChange={props.onLocaleChange} onLogout={props.onLogout}
                />
              }
            />
          </div>
        }
      >
        <div data-console-region="main" tabIndex={-1} style={{ display: 'grid', gap: 'var(--s6)' }}>
          {props.errorMessage && props.errorMessage.length > 0 ? (
            <div data-testid="console-error">
              <TianshuAlert lead={tConsole(locale, 'auth.alertLead')} message={props.errorMessage} />
            </div>
          ) : null}
          {props.children}
        </div>
      </TianshuAppShell>
      <div data-testid="console-toast-root">
        <TianshuToastStack items={activeToasts} onDismiss={(id) => setDismissedToast(id)} />
      </div>
      <ConsoleCommandPalette
        open={paletteOpen} locale={locale} query={paletteQuery}
        items={filterNavItems(vm.paletteAll, paletteQuery)} setQuery={setPaletteQuery} setOpen={setPaletteOpen}
      />
    </div>
  )
}
