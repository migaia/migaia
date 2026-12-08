/** Reactive derivation for Members (roles/grants) and Profile Outbox pages. */
import { defineDerive, normalizeUiLocale } from '@migaia/part-host'
import { CONSOLE_DEFAULT_LOCALE } from '../helpers/preferences.ts'
import type { ITianshuSegmentOption, ITianshuTableColumn } from '@migaia/part-plugin-shadcn'
import { formatRelativeTime } from '../helpers/format.ts'
import { parseMe } from '../helpers/shell-parse.ts'
import { tConsole } from '../messages/console.ts'

type IRowCol = ITianshuTableColumn<Record<string, unknown>>

function asRecords(raw: unknown): readonly Record<string, unknown>[] {
  return Array.isArray(raw) ? (raw as readonly Record<string, unknown>[]) : []
}

/** Computes Members table/filters/options and Profile Outbox rows/columns. */
export function computeMembersOutboxView(stores: {
  readonly session: Record<string, unknown>
  readonly ui: Record<string, unknown>
  readonly catalog: Record<string, unknown>
}) {
  const locale = normalizeUiLocale(stores.session.locale, CONSOLE_DEFAULT_LOCALE)
  const query = String(stores.ui.searchQuery ?? '')
    .trim()
    .toLowerCase()
  const roleFilter = String(stores.ui.roleFilter ?? 'all')
  const c = stores.catalog
  /** Signed-in user record. */
  const me = parseMe(c.me)
  /** Signed-in user id; after a reload only the loaded user record has it. */
  const self = String(stores.session.userId ?? '') || me.userId
  /** Whether the signed-in user owns the open organization (only owners may remove owners). */
  const isOwner =
    me.tenants.find((t) => t.id === String(stores.session.activeTenant ?? ''))?.role === 'owner'

  const memberRows = asRecords(c.members)
    .map((m, i) => {
      const principal =
        typeof m.principal === 'string'
          ? m.principal
          : typeof m.id === 'string'
            ? m.id
            : typeof m.email === 'string'
              ? m.email
              : `mem-${i}`
      const name =
        typeof m.displayName === 'string' && m.displayName !== ''
          ? m.displayName
          : String(m.email ?? principal)
      const email = typeof m.email === 'string' ? m.email : ''
      const role = typeof m.role === 'string' ? m.role : 'member'
      const roleLabel =
        role === 'owner'
          ? tConsole(locale, 'role.owner')
          : role === 'admin'
            ? tConsole(locale, 'role.admin')
            : tConsole(locale, 'role.member')
      const summary =
        email !== '' && email !== name
          ? `${name} · ${email} · ${roleLabel}`
          : `${name} · ${roleLabel}`
      return {
        id: principal,
        principal,
        name,
        email,
        role,
        roleLabel,
        summary,
        /**
         * Not oneself (one leaves instead), and an owner only by an owner: the service refuses
         * both.
         */
        canRemove: principal !== self && (role !== 'owner' || isOwner),
        status: typeof m.status === 'string' ? m.status : 'active'
      }
    })
    .filter(
      (r) =>
        (roleFilter === 'all' || r.role === roleFilter) &&
        (query === '' ||
          r.name.toLowerCase().includes(query) ||
          r.email.toLowerCase().includes(query) ||
          r.principal.toLowerCase().includes(query))
    )

  const roleFilterOptions: readonly ITianshuSegmentOption[] = [
    { id: 'all', label: tConsole(locale, 'common.all') },
    { id: 'owner', label: tConsole(locale, 'role.owner') },
    { id: 'admin', label: tConsole(locale, 'role.admin') },
    { id: 'member', label: tConsole(locale, 'role.member') }
  ]
  const roleEditOptions: readonly ITianshuSegmentOption[] = [
    { id: 'owner', label: tConsole(locale, 'role.owner') },
    { id: 'admin', label: tConsole(locale, 'role.admin') },
    { id: 'member', label: tConsole(locale, 'role.member') }
  ]
  const grantAccessOptions: readonly ITianshuSegmentOption[] = [
    { id: 'read', label: tConsole(locale, 'grant.read') },
    { id: 'write', label: tConsole(locale, 'grant.write') },
    { id: 'admin', label: tConsole(locale, 'grant.admin') },
    { id: 'publish', label: tConsole(locale, 'grant.publish') }
  ]
  /** Workspaces of the organization a member can be granted, labelled by title. */
  const grantWorkspaceOptions = asRecords(c.workspaces)
    .filter((w) => typeof w.id === 'string' && w.id !== '')
    .map((w) => ({ id: String(w.id), label: String(w.title || w.id) }))
  /** Access choices of a new personal token on the profile page. */
  const tokenAccessOptions: readonly ITianshuSegmentOption[] = [
    { id: 'read', label: tConsole(locale, 'profile.tokenAccessRead') },
    { id: 'write', label: tConsole(locale, 'profile.tokenAccessWrite') }
  ]
  const memberColumns: readonly IRowCol[] = [
    { id: 'name', header: tConsole(locale, 'common.name'), field: 'name', bold: true },
    { id: 'email', header: tConsole(locale, 'auth.email'), field: 'email' },
    { id: 'role', header: tConsole(locale, 'members.colRole'), field: 'role', tag: true },
    { id: 'status', header: tConsole(locale, 'common.status'), field: 'status', tag: true }
  ]

  const outboxRows = asRecords(c.outbox).map((o, i) => ({
    id: typeof o.id === 'string' ? o.id : `mail-${i}`,
    to: typeof o.to === 'string' ? o.to : '',
    subject: typeof o.subject === 'string' ? o.subject : String(o.kind ?? ''),
    when: formatRelativeTime((o.createdAt ?? o.at) as string | number | undefined, locale).relative
  }))

  return {
    memberRows,
    memberColumns,
    roleFilterOptions,
    roleEditOptions,
    grantAccessOptions,
    grantWorkspaceOptions,
    tokenAccessOptions,
    hasMembers: memberRows.length > 0,
    isEmptyMembers: memberRows.length === 0,
    outboxRows,
    hasOutbox: outboxRows.length > 0,
    isEmptyOutbox: outboxRows.length === 0
  }
}

export default defineDerive({
  reads: ['session', 'ui', 'catalog'],
  compute: 'computeMembersOutboxView'
})
