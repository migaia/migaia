/**
 * Normative Profile & Dev Outbox settings page (`console-profile-view`) built on
 * `TianshuPageHead`, `TianshuSettingsSection`, `TianshuFormField`, `TianshuFormFooter`,
 * `TianshuDataTable`, `TianshuEmptyState`, and `TianshuDangerZone`.
 */
import type { FormEvent } from 'react'
import { definePart, type IRootProps } from '@migaia/part-host'
import {
  TianshuDangerZone,
  TianshuDataTable,
  TianshuEmptyState,
  TianshuFormField,
  TianshuFormFooter,
  TianshuPageHead,
  TianshuSettingsSection,
  type ITianshuTableColumn
} from '@migaia/part-plugin-shadcn'
import { tConsole } from '../messages/console.ts'

/** One local development email entry in the outbox. */
type IOutboxRow = {
  readonly id?: string
  readonly to?: string
  readonly subject?: string
  readonly kind?: string
}

/** Props accepted by `ConsoleProfileView`. */
type IConsoleProfileViewProps = {
  readonly locale?: string
  readonly tokenName?: string
  readonly outbox?: readonly IOutboxRow[]
  readonly status?: string
  readonly onTokenNameChange?: (value: string) => void
  readonly onCreatePat?: () => void
  readonly onLogout?: () => void
} & IRootProps

/** Submits the personal access token creation form cleanly. */
function submitPatForm(event: FormEvent<HTMLFormElement>, props: IConsoleProfileViewProps): void {
  event.preventDefault()
  if ((props.tokenName ?? '').trim() === '') return
  props.onCreatePat?.()
}

export default definePart({
  component: 'ConsoleProfileView',
  props: {
    locale: 'string',
    tokenName: 'string',
    outbox: 'array',
    status: 'string'
  },
  events: ['tokenNameChange', 'createPat', 'logout'],
  eventPayloads: {
    tokenNameChange: 'string',
    createPat: { type: 'shape', fields: {} },
    logout: { type: 'shape', fields: {} }
  }
})

/** Normative user profile, personal access tokens, and local dev outbox settings page. */
export function ConsoleProfileView(props: IConsoleProfileViewProps) {
  /** Active UI locale. */
  const locale = props.locale === 'en' ? 'en' : 'zh'
  /** Normalized outbox entries. */
  const outboxRows = Array.isArray(props.outbox) ? props.outbox : []
  /** Loading state. */
  const loading = props.status === 'loading'

  /** Outbox table columns. */
  const outboxColumns: readonly ITianshuTableColumn<IOutboxRow>[] = [
    {
      id: 'to',
      header: tConsole(locale, 'profile.colTo'),
      mono: true,
      render: (row) => row.to ?? '—'
    },
    {
      id: 'subject',
      header: tConsole(locale, 'profile.colSubject'),
      render: (row) => row.subject ?? '—'
    },
    {
      id: 'kind',
      header: tConsole(locale, 'profile.colKind'),
      render: (row) => <span className="ts-tag">{row.kind ?? 'mail'}</span>
    }
  ]

  return (
    <div
      {...(props.attrs as object)}
      style={{ ...props.style, display: 'grid', gap: 'var(--s8)', maxWidth: '1040px' }}
      data-testid="console-profile-view"
    >
      <TianshuPageHead
        title={tConsole(locale, 'nav.profile')}
        subtitle={tConsole(locale, 'profile.subtitle')}
      />

      <div className="ts-settings">
        <TianshuSettingsSection
          title={tConsole(locale, 'profile.tokenSecTitle')}
          description={tConsole(locale, 'profile.tokenSecDesc')}
        >
          <form className="ts-form" onSubmit={(e) => submitPatForm(e, props)}>
            <TianshuFormField label={tConsole(locale, 'profile.tokenNameLabel')}>
              <input
                type="text"
                className="ts-input"
                placeholder={tConsole(locale, 'profile.tokenNameExample')}
                value={props.tokenName ?? ''}
                onChange={(e) => props.onTokenNameChange?.(e.target.value)}
              />
            </TianshuFormField>

            <TianshuFormFooter
              secondaryAction={
                <button
                  type="button"
                  className="ts-btn ts-btn-ghost"
                  onClick={() => props.onTokenNameChange?.('')}
                >
                  {tConsole(locale, 'delivery.cancel')}
                </button>
              }
              primaryAction={
                <button
                  type="submit"
                  className="ts-btn ts-btn-primary"
                  data-testid="create-pat-btn"
                >
                  {tConsole(locale, 'profile.createPatBtn')}
                </button>
              }
            />
          </form>
        </TianshuSettingsSection>

        <div style={{ display: 'grid', gap: 'var(--s4)' }}>
          <h2 className="ts-sec-title">{tConsole(locale, 'profile.outboxTitle')}</h2>
          <TianshuDataTable
            columns={outboxColumns}
            rows={outboxRows}
            rowKey={(row) => row.id ?? `${row.to ?? 'mail'}-${row.subject ?? ''}`}
            loading={loading}
            loadingAriaLabel={tConsole(locale, 'list.loading')}
            empty={
              <TianshuEmptyState
                title={tConsole(locale, 'profile.outboxTitle')}
                description={tConsole(locale, 'profile.outboxEmpty')}
              />
            }
          />
        </div>

        <TianshuDangerZone
          title={tConsole(locale, 'profile.sessionTitle')}
          description={tConsole(locale, 'profile.sessionDesc')}
          action={
            <button
              type="button"
              className="ts-btn ts-btn-danger"
              data-testid="profile-logout-btn"
              onClick={() => props.onLogout?.()}
            >
              {tConsole(locale, 'profile.logoutBtn')}
            </button>
          }
        />
      </div>
    </div>
  )
}
