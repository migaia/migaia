/**
 * Normative Tenant Members & Invites list page (`console-members-view`) built on
 * `TianshuListPage`, `TianshuDataTable`, `TianshuPageHead`, `TianshuEmptyState`, and
 * `TianshuDialog`.
 */
import { useState, type FormEvent } from 'react'
import { definePart, type IRootProps } from '@migaia/part-host'
import {
  TianshuDataTable,
  TianshuDialog,
  TianshuEmptyState,
  TianshuFormField,
  TianshuListPage,
  TianshuPageHead,
  type ITianshuListFilter,
  type ITianshuTableColumn
} from '@migaia/part-plugin-shadcn'
import { tConsole } from '../messages/console.ts'

/** One tenant member entry. */
type IMemberRow = {
  readonly id?: string
  readonly email?: string
  readonly displayName?: string
  readonly role?: string
  readonly status?: string
}

/** Props accepted by `ConsoleMembersView`. */
type IConsoleMembersViewProps = {
  readonly locale?: string
  readonly displayName?: string
  readonly email?: string
  readonly me?: unknown
  readonly members?: readonly IMemberRow[]
  readonly status?: string
  readonly inviteEmail?: string
  readonly inviteRole?: string
  readonly onInviteEmailChange?: (value: string) => void
  readonly onInviteRoleChange?: (value: string) => void
  readonly onInviteMember?: () => void
} & IRootProps

/** Ensures the owner / current user row is always present in the members list (R10). */
function mergeCurrentUserMember(
  rawMembers: readonly IMemberRow[],
  props: IConsoleMembersViewProps
): readonly IMemberRow[] {
  const root = props.me as
    | {
        readonly output?: { readonly user?: { readonly id?: string; readonly email?: string; readonly displayName?: string } }
        readonly user?: { readonly id?: string; readonly email?: string; readonly displayName?: string }
      }
    | undefined
  const user = root?.output?.user ?? root?.user
  const email = (props.email || user?.email || '').trim()
  const displayName = (props.displayName || user?.displayName || '').trim()
  if (email === '' && displayName === '') return rawMembers
  const alreadyPresent = rawMembers.some(
    (m) => (email !== '' && m.email === email) || (user?.id !== undefined && m.id === user.id)
  )
  if (alreadyPresent) return rawMembers
  return [
    {
      id: user?.id ?? email,
      email,
      displayName: displayName || email,
      role: 'owner',
      status: 'active'
    },
    ...rawMembers
  ]
}

/** Filters member rows by search text and role in O(n). */
function filterMembers(
  rows: readonly IMemberRow[],
  query: string,
  role: string
): readonly IMemberRow[] {
  const q = query.trim().toLowerCase()
  const out: IMemberRow[] = []
  for (const row of rows) {
    if (role !== 'all' && (row.role ?? 'member') !== role) continue
    if (q !== '') {
      const hay = `${row.email ?? ''} ${row.displayName ?? ''} ${row.role ?? ''}`.toLowerCase()
      if (!hay.includes(q)) continue
    }
    out.push(row)
  }
  return out
}

/** Submits the Invite Member dialog cleanly. */
function submitInviteDialog(
  event: FormEvent<HTMLFormElement>,
  props: IConsoleMembersViewProps,
  setOpen: (open: boolean) => void
): void {
  event.preventDefault()
  if ((props.inviteEmail ?? '').trim() === '') return
  setOpen(false)
  props.onInviteMember?.()
}

export default definePart({
  component: 'ConsoleMembersView',
  props: {
    locale: 'string',
    displayName: 'string',
    email: 'string',
    me: 'object',
    members: 'array',
    status: 'string',
    inviteEmail: 'string',
    inviteRole: 'string'
  },
  events: ['inviteEmailChange', 'inviteRoleChange', 'inviteMember'],
  eventPayloads: {
    inviteEmailChange: 'string',
    inviteRoleChange: 'string',
    inviteMember: { type: 'shape', fields: {} }
  }
})

/** Normative tenant members & tokens list page. */
export function ConsoleMembersView(props: IConsoleMembersViewProps) {
  /** Active UI locale. */
  const locale = props.locale === 'en' ? 'en' : 'zh'
  /** Search query text. */
  const [search, setSearch] = useState('')
  /** Active role filter. */
  const [roleFilter, setRoleFilter] = useState('all')
  /** Invite dialog open state. */
  const [inviteOpen, setInviteOpen] = useState(false)
  /** Normalized member rows (always includes owner / current user per R10). */
  const allRows = mergeCurrentUserMember(
    Array.isArray(props.members) ? props.members : [],
    props
  )
  /** Filtered member rows. */
  const rows = filterMembers(allRows, search, roleFilter)
  /** Loading state. */
  const loading = props.status === 'loading'
  /** Empty state owns the primary button when no members are listed. */
  const isEmpty = !loading && allRows.length === 0

  /** Segmented role filter options. */
  const filters: readonly ITianshuListFilter[] = [
    { id: 'all', label: tConsole(locale, 'members.filterAll') },
    { id: 'admin', label: tConsole(locale, 'members.filterAdmin') },
    { id: 'member', label: tConsole(locale, 'members.filterMember') },
    { id: 'viewer', label: tConsole(locale, 'members.filterViewer') }
  ]

  /** Table columns for tenant members. */
  const columns: readonly ITianshuTableColumn<IMemberRow>[] = [
    {
      id: 'email',
      header: tConsole(locale, 'member.colEmail'),
      render: (row) => (
        <div>
          <b>{row.displayName || row.email || row.id || '—'}</b>
          {row.displayName && row.email ? (
            <div className="ts-mono">{row.email}</div>
          ) : null}
        </div>
      )
    },
    {
      id: 'role',
      header: tConsole(locale, 'member.colRole'),
      render: (row) => <span className="ts-tag">{row.role ?? 'member'}</span>
    },
    {
      id: 'status',
      header: tConsole(locale, 'member.colStatus'),
      render: (row) => (
        <span className="ts-tag">
          <span className="ts-dot ts-dot-ok" />
          {row.status ?? 'active'}
        </span>
      )
    }
  ]

  return (
    <div {...(props.attrs as object)} style={props.style} data-testid="console-members-view">
      <TianshuListPage
        head={
          <TianshuPageHead
            title={tConsole(locale, 'member.title')}
            primaryAction={
              <button
                type="button"
                className={isEmpty || inviteOpen ? 'ts-btn' : 'ts-btn ts-btn-primary'}
                data-testid="members-invite-btn"
                onClick={() => setInviteOpen(true)}
              >
                {tConsole(locale, 'member.inviteBtn')}
              </button>
            }
          />
        }
        searchValue={search}
        searchPlaceholder={tConsole(locale, 'members.searchPlaceholder')}
        searchAriaLabel={tConsole(locale, 'members.searchPlaceholder')}
        onSearchChange={setSearch}
        filters={filters}
        activeFilter={roleFilter}
        onFilterChange={setRoleFilter}
        countLabel={tConsole(locale, 'list.countTotal').replace('{n}', String(rows.length))}
      >
        <TianshuDataTable
          columns={columns}
          rows={rows}
          rowKey={(row) => row.id ?? row.email ?? 'member'}
          loading={loading}
          loadingAriaLabel={tConsole(locale, 'list.loading')}
          empty={
            <TianshuEmptyState
              title={tConsole(locale, 'member.title')}
              description={tConsole(locale, 'members.empty')}
              primaryAction={
                <button
                  type="button"
                  className={inviteOpen ? 'ts-btn' : 'ts-btn ts-btn-primary'}
                  onClick={() => setInviteOpen(true)}
                >
                  {tConsole(locale, 'member.inviteBtn')}
                </button>
              }
            />
          }
        />
      </TianshuListPage>

      <TianshuDialog
        open={inviteOpen}
        title={tConsole(locale, 'members.inviteDialogTitle')}
        description={tConsole(locale, 'members.inviteDialogDesc')}
        onClose={() => setInviteOpen(false)}
        footer={
          <>
            <button
              type="button"
              className="ts-btn ts-btn-ghost"
              onClick={() => setInviteOpen(false)}
            >
              {tConsole(locale, 'delivery.cancel')}
            </button>
            <button type="submit" form="invite-member-dialog-form" className="ts-btn ts-btn-primary">
              {tConsole(locale, 'member.inviteBtn')}
            </button>
          </>
        }
      >
        <form
          id="invite-member-dialog-form"
          style={{ display: 'grid', gap: 'var(--s5)' }}
          onSubmit={(e) => submitInviteDialog(e, props, setInviteOpen)}
        >
          <TianshuFormField label={tConsole(locale, 'members.emailLabel')}>
            <input
              type="email"
              className="ts-input"
              placeholder={tConsole(locale, 'members.emailExample')}
              value={props.inviteEmail ?? ''}
              onChange={(e) => props.onInviteEmailChange?.(e.target.value)}
            />
          </TianshuFormField>
          <TianshuFormField label={tConsole(locale, 'members.roleLabel')}>
            <select
              className="ts-input"
              value={props.inviteRole || 'member'}
              onChange={(e) => props.onInviteRoleChange?.(e.target.value)}
            >
              <option value="admin">{tConsole(locale, 'members.filterAdmin')}</option>
              <option value="member">{tConsole(locale, 'members.filterMember')}</option>
              <option value="viewer">{tConsole(locale, 'members.filterViewer')}</option>
            </select>
          </TianshuFormField>
        </form>
      </TianshuDialog>
    </div>
  )
}
