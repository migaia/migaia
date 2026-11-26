/** Normative Tenant Members & Invites list view (`console-members-view`). */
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
import {
  filterMembers,
  mergeCurrentUserMember,
  type IMemberRow
} from '../helpers/list-views-data.ts'
import { tConsole } from '../messages/console.ts'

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

/** Submits the Invite Member dialog cleanly. */
function submitInviteDialog(event: FormEvent<HTMLFormElement>, props: IConsoleMembersViewProps, setOpen: (open: boolean) => void): void {
  event.preventDefault()
  if ((props.inviteEmail ?? '').trim() === '') return
  setOpen(false)
  props.onInviteMember?.()
}

export default definePart({
  component: 'ConsoleMembersView',
  props: { locale: 'string', displayName: 'string', email: 'string', me: 'object', members: 'array', status: 'string', inviteEmail: 'string', inviteRole: 'string' },
  events: ['inviteEmailChange', 'inviteRoleChange', 'inviteMember'],
  eventPayloads: {
    inviteEmailChange: 'string',
    inviteRoleChange: 'string',
    inviteMember: { type: 'shape', fields: {} }
  }
})

/** Normative tenant members & tokens list page. */
export function ConsoleMembersView(props: IConsoleMembersViewProps) {
  const locale = props.locale === 'en' ? 'en' : 'zh'
  const [search, setSearch] = useState('')
  const [roleFilter, setRoleFilter] = useState('all')
  const [inviteOpen, setInviteOpen] = useState(false)
  const allRows = mergeCurrentUserMember(Array.isArray(props.members) ? props.members : [], props.me, props.email, props.displayName)
  const rows = filterMembers(allRows, search, roleFilter)
  const loading = props.status === 'loading'
  const isEmpty = !loading && allRows.length === 0
  const headBtnClass = isEmpty || inviteOpen ? 'ts-btn' : 'ts-btn ts-btn-primary'
  const emptyBtnClass = inviteOpen ? 'ts-btn' : 'ts-btn ts-btn-primary'
  const filters: readonly ITianshuListFilter[] = [
    { id: 'all', label: tConsole(locale, 'members.filterAll') },
    { id: 'admin', label: tConsole(locale, 'members.filterAdmin') },
    { id: 'member', label: tConsole(locale, 'members.filterMember') },
    { id: 'viewer', label: tConsole(locale, 'members.filterViewer') }
  ]
  const columns: readonly ITianshuTableColumn<IMemberRow>[] = [
    {
      id: 'email',
      header: tConsole(locale, 'member.colEmail'),
      render: (row) => (
        <div>
          <b>{row.displayName || row.email || row.id || '—'}</b>
          {row.displayName && row.email ? <div className="ts-mono">{row.email}</div> : null}
        </div>
      )
    },
    { id: 'role', header: tConsole(locale, 'member.colRole'), render: (row) => <span className="ts-tag">{row.role ?? 'member'}</span> },
    { id: 'status', header: tConsole(locale, 'member.colStatus'), render: (row) => <span className="ts-tag"><span className="ts-dot ts-dot-ok" />{row.status ?? 'active'}</span> }
  ]

  return (
    <div {...(props.attrs as object)} style={props.style} data-testid="console-members-view">
      <TianshuListPage
        head={
          <TianshuPageHead
            title={tConsole(locale, 'member.title')}
            primaryAction={<button type="button" className={headBtnClass} data-testid="members-invite-btn" onClick={() => setInviteOpen(true)}>{tConsole(locale, 'member.inviteBtn')}</button>}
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
              primaryAction={<button type="button" className={emptyBtnClass} onClick={() => setInviteOpen(true)}>{tConsole(locale, 'member.inviteBtn')}</button>}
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
            <button type="button" className="ts-btn ts-btn-ghost" onClick={() => setInviteOpen(false)}>{tConsole(locale, 'delivery.cancel')}</button>
            <button type="submit" form="invite-member-dialog-form" className="ts-btn ts-btn-primary">{tConsole(locale, 'member.inviteBtn')}</button>
          </>
        }
      >
        <form id="invite-member-dialog-form" style={{ display: 'grid', gap: 'var(--s5)' }} onSubmit={(e) => submitInviteDialog(e, props, setInviteOpen)}>
          <TianshuFormField label={tConsole(locale, 'members.emailLabel')}>
            <input type="email" className="ts-input" placeholder={tConsole(locale, 'members.emailExample')} value={props.inviteEmail ?? ''} onChange={(e) => props.onInviteEmailChange?.(e.target.value)} />
          </TianshuFormField>
          <TianshuFormField label={tConsole(locale, 'members.roleLabel')}>
            <select className="ts-input" value={props.inviteRole || 'member'} onChange={(e) => props.onInviteRoleChange?.(e.target.value)}>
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
