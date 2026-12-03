/** Reactive derivation for the cross-level `Cmd/Ctrl+K` command palette rows. */
import { defineDerive, normalizeUiLocale } from '@migaia/part-host'
import { CONSOLE_DEFAULT_LOCALE } from '../helpers/preferences.ts'
import { parseMe, resolveTenantLabel } from '../helpers/shell-parse.ts'
import { buildTenantPages } from '../helpers/shell-tenant-nav.ts'
import { tConsole } from '../messages/console.ts'

/** Computes filtered command-palette jump rows across tenant, workspaces, projects, and pages. */
export function computeCommandPaletteView(stores: {
  readonly session: Record<string, unknown>
  readonly ui: Record<string, unknown>
  readonly catalog: Record<string, unknown>
}) {
  const { session: s, ui: u, catalog: c } = stores
  const locale = normalizeUiLocale(s.locale, CONSOLE_DEFAULT_LOCALE)
  const tenant = String(s.activeTenant ?? '')
  const workspace = String(s.activeWorkspace ?? '')
  const currentPath = String(c.currentPath ?? '/')
  const me = parseMe(c.me)
  const userName = String(
    s.displayName || me.userDisplayName || s.email || me.userEmail || tConsole(locale, 'user.menu')
  )
  const matched = me.tenants.find((t) => t.id === tenant)
  const tenantName = resolveTenantLabel(matched, tenant, userName, locale)
  const currentRole = matched?.role ?? 'member'
  const isReadOnlyDemo = matched?.name === 'Demo' || tenant === 'demo' || currentRole === 'member'
  const tPrefix = tenant !== '' ? `/t/${encodeURIComponent(tenant)}` : ''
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
  const tenantPages = buildTenantPages(tPrefix, currentPath, isReadOnlyDemo, locale)
  const q = String(u.paletteQuery ?? '')
    .trim()
    .toLowerCase()
  const paletteRows = [
    ...(tenant !== '' ? [{ id: tPrefix, label: tenantName, path: tPrefix }] : []),
    ...wsList.map((w) => ({
      id: `${tPrefix}/w/${w.id}`,
      label: w.title,
      path: `${tPrefix}/w/${encodeURIComponent(w.id)}`
    })),
    ...projList.map((p) => ({
      id: `${tPrefix}/w/${p.workspace ?? workspace}/p/${p.id}`,
      label: p.title,
      path: `${tPrefix}/w/${encodeURIComponent(p.workspace ?? workspace)}/p/${encodeURIComponent(p.id)}`
    })),
    ...tenantPages.map((p) => ({ id: p.href ?? p.id, label: p.label, path: p.href ?? '' })),
    { id: '/me', label: tConsole(locale, 'nav.profile'), path: '/me' }
  ].filter((r) => q === '' || r.label.toLowerCase().includes(q) || r.path.toLowerCase().includes(q))
  return { paletteRows }
}

export default defineDerive({
  reads: ['session', 'ui', 'catalog'],
  compute: 'computeCommandPaletteView'
})
