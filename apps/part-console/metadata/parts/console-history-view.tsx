/**
 * Normative Version History list page (`console-history-view`) built on `TianshuListPage`,
 * `TianshuDataTable`, `TianshuPageHead`, `TianshuEmptyState`, and `TianshuDialog` (for Save
 * Version and destructive Restore confirmation).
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
  type ITianshuTableColumn
} from '@migaia/part-plugin-shadcn'
import { formatDateTime } from '../helpers/format.ts'
import { ConsoleProjectTabs } from '../helpers/project-tabs.tsx'
import { tConsole } from '../messages/console.ts'

/** One named version row displayed in the history table. */
type IVersionRow = {
  readonly id?: string
  readonly name?: string
  readonly hash?: string
  readonly createdAt?: string | number
}

/** Props accepted by `ConsoleHistoryView`. */
type IConsoleHistoryViewProps = {
  readonly tenant?: string
  readonly workspace?: string
  readonly project?: string
  readonly locale?: string
  readonly versions?: readonly IVersionRow[]
  readonly status?: string
  readonly onSaveVersion?: (name: string) => void
  readonly onRestoreVersion?: (versionId: string) => void
} & IRootProps

/** Filters version rows by search query in O(n). */
function filterVersions(rows: readonly IVersionRow[], query: string): readonly IVersionRow[] {
  const q = query.trim().toLowerCase()
  if (q === '') return rows
  const out: IVersionRow[] = []
  for (const row of rows) {
    const hay = `${row.name ?? ''} ${row.id ?? ''} ${row.hash ?? ''}`.toLowerCase()
    if (hay.includes(q)) out.push(row)
  }
  return out
}

/** Submits the Save Named Version dialog cleanly. */
function submitSaveVersion(
  event: FormEvent<HTMLFormElement>,
  name: string,
  setName: (next: string) => void,
  setSaveOpen: (open: boolean) => void,
  onSaveVersion?: (name: string) => void
): void {
  event.preventDefault()
  const trimmed = name.trim()
  if (trimmed === '') return
  onSaveVersion?.(trimmed)
  setName('')
  setSaveOpen(false)
}

export default definePart({
  component: 'ConsoleHistoryView',
  props: {
    tenant: 'string',
    workspace: 'string',
    project: 'string',
    locale: 'string',
    versions: 'array',
    status: 'string'
  },
  events: ['saveVersion', 'restoreVersion'],
  eventPayloads: {
    saveVersion: { type: 'shape', fields: { name: 'string' } },
    restoreVersion: { type: 'shape', fields: { versionId: 'string' } }
  }
})

/** Normative named project versions list page with Save and Restore dialogs. */
export function ConsoleHistoryView(props: IConsoleHistoryViewProps) {
  /** Active UI locale. */
  const locale = props.locale === 'en' ? 'en' : 'zh'
  /** Search query text. */
  const [search, setSearch] = useState('')
  /** Save-version dialog open state. */
  const [saveOpen, setSaveOpen] = useState(false)
  /** New version name draft. */
  const [versionName, setVersionName] = useState('')
  /** Version id awaiting destructive restore confirmation. */
  const [confirmId, setConfirmId] = useState<string | undefined>(undefined)
  /** Normalized versions list. */
  const allRows = Array.isArray(props.versions) ? props.versions : []
  /** Filtered versions list. */
  const rows = filterVersions(allRows, search)
  /** Whether the resource is currently loading. */
  const loading = props.status === 'loading'
  /** Whether there are no saved versions yet. */
  const isEmpty = !loading && allRows.length === 0

  /** Table columns for saved project versions. */
  const columns: readonly ITianshuTableColumn<IVersionRow>[] = [
    {
      id: 'name',
      header: tConsole(locale, 'history.colVersion'),
      render: (row) => <b>{row.name ?? row.id ?? '—'}</b>
    },
    {
      id: 'hash',
      header: tConsole(locale, 'history.colHash'),
      mono: true,
      numeric: true,
      render: (row) => row.hash ?? '—'
    },
    {
      id: 'time',
      header: tConsole(locale, 'history.colTime'),
      numeric: true,
      muted: true,
      render: (row) => formatDateTime(row.createdAt, locale)
    },
    {
      id: 'actions',
      header: '',
      align: 'right',
      render: (row) => {
        const id = row.id ?? row.name ?? ''
        return (
          <button
            type="button"
            className="ts-btn ts-btn-sm ts-btn-danger"
            data-testid="history-restore-btn"
            onClick={() => setConfirmId(id)}
          >
            {tConsole(locale, 'history.restoreBtn')}
          </button>
        )
      }
    }
  ]

  return (
    <div {...(props.attrs as object)} style={props.style} data-testid="console-history-view">
      <TianshuListPage
        head={
          <TianshuPageHead
            title={props.project || tConsole(locale, 'history.title')}
            subtitle={
              props.workspace && props.project ? (
                <span className="ts-mono">
                  {props.workspace}/{props.project}
                </span>
              ) : (
                tConsole(locale, 'history.title')
              )
            }
            primaryAction={
              <button
                type="button"
                className={isEmpty || saveOpen ? 'ts-btn' : 'ts-btn ts-btn-primary'}
                data-testid="history-save-btn"
                onClick={() => setSaveOpen(true)}
              >
                {tConsole(locale, 'history.createBtn')}
              </button>
            }
          />
        }
        tabs={
          <ConsoleProjectTabs
            tenant={props.tenant ?? ''}
            workspace={props.workspace ?? ''}
            project={props.project ?? ''}
            locale={locale}
            activeTab="history"
          />
        }
        searchValue={search}
        searchPlaceholder={tConsole(locale, 'history.searchPlaceholder')}
        searchAriaLabel={tConsole(locale, 'history.searchPlaceholder')}
        onSearchChange={setSearch}
        countLabel={tConsole(locale, 'list.countTotal').replace('{n}', String(rows.length))}
      >
        <TianshuDataTable
          columns={columns}
          rows={rows}
          rowKey={(row) => row.id ?? row.name ?? 'ver'}
          loading={loading}
          loadingAriaLabel={tConsole(locale, 'list.loading')}
          empty={
            <TianshuEmptyState
              title={tConsole(locale, 'history.title')}
              description={tConsole(locale, 'history.empty')}
              primaryAction={
                <button
                  type="button"
                  className={saveOpen ? 'ts-btn' : 'ts-btn ts-btn-primary'}
                  onClick={() => setSaveOpen(true)}
                >
                  {tConsole(locale, 'history.createBtn')}
                </button>
              }
            />
          }
        />
      </TianshuListPage>

      <TianshuDialog
        open={saveOpen}
        title={tConsole(locale, 'history.saveDialogTitle')}
        description={tConsole(locale, 'history.saveDialogDesc')}
        onClose={() => setSaveOpen(false)}
        footer={
          <>
            <button
              type="button"
              className="ts-btn ts-btn-ghost"
              onClick={() => setSaveOpen(false)}
            >
              {tConsole(locale, 'delivery.cancel')}
            </button>
            <button
              type="submit"
              form="save-version-dialog-form"
              className="ts-btn ts-btn-primary"
            >
              {tConsole(locale, 'history.createBtn')}
            </button>
          </>
        }
      >
        <form
          id="save-version-dialog-form"
          style={{ display: 'grid', gap: 'var(--s5)' }}
          onSubmit={(e) =>
            submitSaveVersion(e, versionName, setVersionName, setSaveOpen, props.onSaveVersion)
          }
        >
          <TianshuFormField label={tConsole(locale, 'history.versionNameLabel')}>
            <input
              type="text"
              className="ts-input"
              placeholder={tConsole(locale, 'history.versionNameExample')}
              value={versionName}
              onChange={(e) => setVersionName(e.target.value)}
            />
          </TianshuFormField>
        </form>
      </TianshuDialog>

      <TianshuDialog
        open={confirmId !== undefined}
        title={tConsole(locale, 'history.restoreConfirmTitle')}
        description={tConsole(locale, 'history.restoreConfirmDesc')}
        onClose={() => setConfirmId(undefined)}
        footer={
          <>
            <button
              type="button"
              className="ts-btn ts-btn-ghost"
              onClick={() => setConfirmId(undefined)}
            >
              {tConsole(locale, 'delivery.cancel')}
            </button>
            <button
              type="button"
              className="ts-btn ts-btn-danger"
              data-testid="restore-confirm-btn"
              onClick={() => {
                if (confirmId !== undefined) props.onRestoreVersion?.(confirmId)
                setConfirmId(undefined)
              }}
            >
              {tConsole(locale, 'delivery.confirm')}
            </button>
          </>
        }
      >
        <div data-testid="restore-confirm-dialog" className="ts-muted" style={{ fontSize: '13px' }}>
          {tConsole(locale, 'history.restoreConfirmDesc')}
        </div>
      </TianshuDialog>
    </div>
  )
}
