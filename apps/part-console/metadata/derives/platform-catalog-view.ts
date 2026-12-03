/** Reactive derivation for Platform Admin libraries and user directory tables (`/platform`). */
import { defineDerive, normalizeUiLocale } from '@migaia/part-host'
import { CONSOLE_DEFAULT_LOCALE } from '../helpers/preferences.ts'
import type { ITianshuTableColumn } from '@migaia/part-plugin-shadcn'
import { resolveMaterialDisplay } from '../helpers/data-rows.ts'
import { parseMe } from '../helpers/shell-parse.ts'
import { tConsole } from '../messages/console.ts'

/** Table column shape for Platform Admin library and user sections. */
type IRowCol = ITianshuTableColumn<Record<string, unknown>>

/** Coerces an unknown store field to a readonly record array. */
function asRecords(raw: unknown): readonly Record<string, unknown>[] {
  return Array.isArray(raw) ? (raw as readonly Record<string, unknown>[]) : []
}

/** Localizes a role string (`owner` / `admin` / `member`) via the console message catalog. */
function localizeRole(raw: unknown, locale: string): string {
  const role = typeof raw === 'string' ? raw.toLowerCase() : 'member'
  if (role === 'owner') return tConsole(locale, 'role.owner')
  if (role === 'admin') return tConsole(locale, 'role.admin')
  return tConsole(locale, 'role.member')
}

/** Computes Platform Admin platform libraries and registered user tables. */
export function computePlatformCatalogView(stores: {
  readonly session: Record<string, unknown>
  readonly catalog: Record<string, unknown>
}) {
  const locale = normalizeUiLocale(stores.session.locale, CONSOLE_DEFAULT_LOCALE)
  const c = stores.catalog
  const rawMc = c.materialCenter as
    | { readonly items?: readonly Record<string, unknown>[] }
    | null
    | undefined
  const mcPlatformItems = asRecords(rawMc?.items).filter((m) => m.scope === 'platform')
  const libSource = mcPlatformItems.length > 0 ? mcPlatformItems : asRecords(c.materials)
  const libraryRows = libSource.slice(0, 30).map((m, i) => {
    const rawId =
      typeof m.address === 'string' ? m.address : typeof m.id === 'string' ? m.id : `lib-${i}`
    const rawUnitId = typeof m.id === 'string' && m.id.trim() !== '' ? m.id.trim() : rawId
    const rawTitle =
      m.title ??
      (typeof m.name === 'string' && m.name.trim() !== '' && m.name.trim() !== rawUnitId
        ? m.name.trim()
        : undefined)
    const resolved = resolveMaterialDisplay(rawUnitId, rawTitle, m.description, locale)
    return {
      id: rawId,
      name: resolved.label,
      nameMono: !resolved.hasTitle,
      version: typeof m.version === 'string' && m.version.trim() !== '' ? m.version.trim() : ''
    }
  })
  const hasLibraryVersion = libraryRows.some((r) => r.version !== '')
  const libraryColumns: readonly IRowCol[] = [
    {
      id: 'name',
      header: tConsole(locale, 'common.name'),
      field: 'name',
      bold: true,
      monoField: 'nameMono'
    },
    { id: 'id', header: tConsole(locale, 'common.id'), field: 'id' },
    ...(hasLibraryVersion
      ? [
          {
            id: 'version',
            header: tConsole(locale, 'materials.colVersion'),
            field: 'version',
            align: 'right' as const
          }
        ]
      : [])
  ]
  const rawMembers = asRecords(c.members)
  const me = parseMe(c.me)
  const userRows =
    rawMembers.length > 0
      ? rawMembers.map((m, i) => ({
          id:
            typeof m.principal === 'string'
              ? m.principal
              : typeof m.id === 'string'
                ? m.id
                : `user-${i}`,
          name:
            typeof m.displayName === 'string' && m.displayName.trim() !== ''
              ? m.displayName.trim()
              : typeof m.name === 'string' && m.name.trim() !== ''
                ? m.name.trim()
                : String(m.email ?? m.principal ?? '—'),
          email: typeof m.email === 'string' && m.email.trim() !== '' ? m.email.trim() : '—',
          role: localizeRole(m.role, locale)
        }))
      : me.userEmail !== '' || me.userDisplayName !== ''
        ? [
            {
              id: 'current-user',
              name: me.userDisplayName || me.userEmail,
              email: me.userEmail || '—',
              role: tConsole(locale, 'role.owner')
            }
          ]
        : []
  const userColumns: readonly IRowCol[] = [
    { id: 'name', header: tConsole(locale, 'common.name'), field: 'name', bold: true },
    { id: 'email', header: tConsole(locale, 'platform.colEmail'), field: 'email' },
    { id: 'role', header: tConsole(locale, 'platform.colRole'), field: 'role', tag: true }
  ]
  return { libraryRows, libraryColumns, userRows, userColumns }
}

export default defineDerive({
  reads: ['session', 'catalog'],
  compute: 'computePlatformCatalogView'
})
