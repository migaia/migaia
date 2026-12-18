/**
 * Reactive derivation for shell header, user/tenant metadata, preferences, toasts, and tenant
 * selector.
 */
import { defineDerive, normalizeUiLocale } from '@migaia/part-host'
import { CONSOLE_DEFAULT_LOCALE } from '../helpers/preferences.ts'
import type { ITianshuSegmentOption, ITianshuToastItem } from '@migaia/part-plugin-shadcn'
import { readLastTenant } from '../helpers/nav.ts'
import { parseMe, resolveTenantLabel } from '../helpers/shell-parse.ts'
import { tConsole, type IConsoleMessageKey } from '../messages/console.ts'

/** Quick locale button message key keyed by canonical console UI locale. */
const QUICK_LOCALE_KEY: Readonly<Record<'zh' | 'en', IConsoleMessageKey>> = {
  zh: 'user.localeShortZh',
  en: 'user.localeShortEn'
}

/**
 * Computes shell identity, permissions, theme/locale options, toasts, errors, and tenant picker
 * rows.
 */
export function computeShellView(stores: {
  readonly session: Record<string, unknown>
  readonly ui: Record<string, unknown>
  readonly catalog: Record<string, unknown>
}) {
  const s = stores.session
  const u = stores.ui
  const c = stores.catalog
  const locale = normalizeUiLocale(s.locale, CONSOLE_DEFAULT_LOCALE)
  const tenant = String(s.activeTenant ?? '')
  const me = parseMe(c.me)
  const userName = String(
    s.displayName || me.userDisplayName || s.email || me.userEmail || tConsole(locale, 'user.menu')
  )
  const userEmail = String(s.email || me.userEmail || '') || undefined
  const matched = me.tenants.find((t) => t.id === tenant)
  const tenantName = resolveTenantLabel(matched, tenant, userName, locale)
  const currentRole = matched?.role ?? 'member'
  const isReadOnlyDemo = matched?.name === 'Demo' || tenant === 'demo' || currentRole === 'member'
  const isOrgAdmin = !isReadOnlyDemo && (currentRole === 'owner' || currentRole === 'admin')

  const themeOptions: readonly ITianshuSegmentOption[] = [
    { id: 'light', label: tConsole(locale, 'user.themeLight') },
    { id: 'dark', label: tConsole(locale, 'user.themeDark') },
    { id: 'system', label: tConsole(locale, 'user.themeSystem') }
  ]
  const localeOptions: readonly ITianshuSegmentOption[] = [
    { id: 'zh', label: tConsole(locale, 'user.localeZh') },
    { id: 'en', label: tConsole(locale, 'user.localeEn') }
  ]
  /** Address of the open organization. */
  const tenantPath = `/t/${encodeURIComponent(tenant)}`
  /** Address of the open workspace. */
  const workspacePath = `${tenantPath}/w/${encodeURIComponent(String(s.activeWorkspace ?? ''))}`
  const toast = String(s.statusMessage ?? '')
  const activeToasts: readonly ITianshuToastItem[] =
    toast !== '' && toast !== String(u.dismissedToast ?? '')
      ? [{ id: toast, message: toast, tone: 'ok', durationMs: 3500 }]
      : []

  const lastTenantId = readLastTenant()
  const tenantFilter = String(u.tenantQuery ?? '')
    .trim()
    .toLowerCase()
  const rawSelectRows = me.tenants.map((t) => {
    const label = resolveTenantLabel(t, t.id, userName, locale)
    const roleTag =
      t.role === 'owner'
        ? tConsole(locale, 'role.owner')
        : t.role === 'admin'
          ? tConsole(locale, 'role.admin')
          : tConsole(locale, 'role.memberReadOnly')
    const isLastUsed = lastTenantId !== '' && t.id === lastTenantId
    const suffix = isLastUsed
      ? ` · ${roleTag} · ${tConsole(locale, 'tenant.lastUsedTag')}`
      : ` · ${roleTag}`
    return {
      id: t.id,
      name: label,
      kindTag: roleTag,
      displayLabel: `${label}${suffix}`,
      isLastUsed
    }
  })
  const filteredSelectRows =
    tenantFilter === ''
      ? rawSelectRows
      : rawSelectRows.filter(
          (r) =>
            r.name.toLowerCase().includes(tenantFilter) ||
            r.id.toLowerCase().includes(tenantFilter) ||
            r.kindTag.toLowerCase().includes(tenantFilter)
        )
  const selectTenantRows = [
    ...filteredSelectRows.filter((r) => r.isLastUsed),
    ...filteredSelectRows.filter((r) => !r.isLastUsed)
  ]
  const rawAvatarSource = String(
    s.displayName || me.userDisplayName || s.email || me.userEmail || ''
  ).trim()

  return {
    tenantName,
    tenantPath,
    workspacePath,
    newWorkspacePath: `${tenantPath}/new`,
    newProjectPath: `${workspacePath}/new`,
    isReadOnlyDemo,
    isOrgAdmin,
    canWrite: isOrgAdmin,
    hasSingleTenant: me.tenants.length <= 1,
    selectTenantRows,
    selectTenantEmpty: me.tenants.length > 0 && selectTenantRows.length === 0,
    userName,
    userEmail,
    userInitial: (rawAvatarSource.slice(0, 1) || 'U').toUpperCase(),
    quickLocaleLabel: tConsole(locale, QUICK_LOCALE_KEY[locale]),
    themeOptions,
    localeOptions,
    activeToasts,
    workspaceMissing: String(stores.catalog.missingWorkspace ?? '') !== '',
    hasError: String(s.errorMessage ?? '').trim() !== '',
    errorMessage: String(s.errorMessage ?? ''),
    railHiddenAttr: u.railCollapsed === true ? '' : undefined
  }
}

export default defineDerive({
  reads: ['session', 'ui', 'catalog'],
  compute: 'computeShellView'
})
