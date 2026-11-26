/**
 * Normative Builds & Environments list page (`console-builds-view`) built on `TianshuListPage`,
 * `TianshuDataTable`, `TianshuPageHead`, `TianshuEmptyState`, and `TianshuDialog`: matches the
 * 天枢 "列表页" reference screen with search, segmented status filters, 52px table rows, status
 * dot tags, right-aligned row actions, logs drawer, and destructive rollback confirmation dialog.
 */
import { useState } from 'react'
import { definePart, type IRootProps } from '@migaia/part-host'
import {
  TianshuDataTable,
  TianshuDialog,
  TianshuEmptyState,
  TianshuListPage,
  TianshuPageHead,
  type ITianshuListFilter,
  type ITianshuTableColumn
} from '@migaia/part-plugin-shadcn'
import { formatDateTime } from '../helpers/format.ts'
import { ConsoleProjectTabs } from '../helpers/project-tabs.tsx'
import { tConsole } from '../messages/console.ts'

/** One build record rendered in the builds & environments view. */
type IBuildRow = {
  readonly id?: string
  readonly status?: string
  readonly env?: string
  readonly createdAt?: string | number
  readonly logs?: string
  readonly version?: string
  readonly actor?: string
}

/** Props accepted by `ConsoleBuildsView`. */
type IConsoleBuildsViewProps = {
  readonly tenant?: string
  readonly workspace?: string
  readonly project?: string
  readonly locale?: string
  readonly projects?: unknown
  readonly builds?: readonly IBuildRow[]
  readonly status?: string
  readonly onTriggerBuild?: () => void
  readonly onPromote?: () => void
  readonly onRollback?: () => void
} & IRootProps

/** Resolves human project display name from `catalog.projects`, falling back to `projectId`. */
function resolveBuildProjectTitle(projectsRaw: unknown, projectId: string): string {
  if (!Array.isArray(projectsRaw)) return projectId
  for (const item of projectsRaw) {
    const rec = item as Record<string, unknown>
    if (rec.id === projectId && typeof rec.title === 'string' && rec.title.trim() !== '') {
      return rec.title.trim()
    }
  }
  return projectId
}

/** Classifies a raw build status into a normalized filter bucket. */
function normalizeBuildBucket(status?: string): 'success' | 'failed' | 'running' {
  const s = (status ?? '').toLowerCase()
  if (s.includes('fail') || s.includes('err')) return 'failed'
  if (s.includes('run') || s.includes('queue') || s.includes('pend')) return 'running'
  return 'success'
}

/** Filters build rows by search text and active status bucket in O(n). */
function filterBuildRows(
  rows: readonly IBuildRow[],
  query: string,
  bucket: string
): readonly IBuildRow[] {
  const q = query.trim().toLowerCase()
  const out: IBuildRow[] = []
  for (const row of rows) {
    if (bucket !== 'all' && normalizeBuildBucket(row.status) !== bucket) continue
    if (q !== '') {
      const hay = `${row.id ?? ''} ${row.status ?? ''} ${row.env ?? ''} ${row.version ?? ''}`.toLowerCase()
      if (!hay.includes(q)) continue
    }
    out.push(row)
  }
  return out
}

export default definePart({
  component: 'ConsoleBuildsView',
  props: {
    tenant: 'string',
    workspace: 'string',
    project: 'string',
    locale: 'string',
    projects: 'array',
    builds: 'array',
    status: 'string'
  },
  events: ['triggerBuild', 'promote', 'rollback'],
  eventPayloads: {
    triggerBuild: { type: 'shape', fields: { project: 'string' } },
    promote: { type: 'shape', fields: { from: 'string', to: 'string' } },
    rollback: { type: 'shape', fields: { env: 'string' } }
  }
})

/** Normative builds, logs viewer, and environment pointers list page. */
export function ConsoleBuildsView(props: IConsoleBuildsViewProps) {
  /** Active UI locale. */
  const locale = props.locale === 'en' ? 'en' : 'zh'
  /** Search query text. */
  const [search, setSearch] = useState('')
  /** Active status filter (`all` | `success` | `failed` | `running`). */
  const [filter, setFilter] = useState('all')
  /** Selected build id for log inspection. */
  const [selectedId, setSelectedId] = useState('')
  /** Whether the rollback confirmation dialog is open. */
  const [rollbackConfirm, setRollbackConfirm] = useState(false)
  /** Normalized builds list. */
  const allRows = Array.isArray(props.builds) ? props.builds : []
  /** Filtered build rows. */
  const rows = filterBuildRows(allRows, search, filter)
  /** Active build row whose logs are displayed. */
  const activeBuild = allRows.find((r) => r.id === selectedId)
  /** Whether the resource is currently loading. */
  const loading = props.status === 'loading'
  /** Whether there are no rows (empty state owns primary CTA). */
  const isEmpty = !loading && allRows.length === 0

  /** Segmented status filter options. */
  const filters: readonly ITianshuListFilter[] = [
    { id: 'all', label: tConsole(locale, 'list.filterAll') },
    { id: 'success', label: tConsole(locale, 'list.filterSuccess') },
    { id: 'failed', label: tConsole(locale, 'list.filterFailed') },
    { id: 'running', label: tConsole(locale, 'list.filterRunning') }
  ]

  /** Table columns matching reference Builds list page. */
  const columns: readonly ITianshuTableColumn<IBuildRow>[] = [
    {
      id: 'id',
      header: tConsole(locale, 'delivery.colBuild'),
      mono: true,
      numeric: true,
      render: (row) => <b className="ts-num">{row.id ?? '—'}</b>
    },
    {
      id: 'status',
      header: tConsole(locale, 'delivery.colStatus'),
      render: (row) => {
        const bucket = normalizeBuildBucket(row.status)
        const dotClass =
          bucket === 'failed'
            ? 'ts-dot ts-dot-danger'
            : bucket === 'running'
              ? 'ts-dot ts-dot-warn'
              : 'ts-dot ts-dot-ok'
        return (
          <span className="ts-tag">
            <span className={dotClass} />
            {row.status ?? tConsole(locale, 'list.filterSuccess')}
          </span>
        )
      }
    },
    {
      id: 'env',
      header: tConsole(locale, 'delivery.colEnv'),
      render: (row) => (
        <span className="ts-tag">
          {row.env === 'prod' ? <span className="ts-dot ts-dot-acc" /> : null}
          {row.env ?? 'dev'}
        </span>
      )
    },
    {
      id: 'time',
      header: tConsole(locale, 'delivery.colTime'),
      numeric: true,
      muted: true,
      render: (row) => formatDateTime(row.createdAt, locale)
    },
    {
      id: 'actions',
      header: '',
      align: 'right',
      render: (row) => (
        <div style={{ display: 'inline-flex', gap: 'var(--s2)' }}>
          <button
            type="button"
            className="ts-btn ts-btn-sm ts-btn-ghost"
            onClick={() => setSelectedId(row.id ?? '')}
          >
            {tConsole(locale, 'builds.viewLogs')}
          </button>
          <button
            type="button"
            className="ts-btn ts-btn-sm"
            onClick={() => props.onPromote?.()}
          >
            {tConsole(locale, 'builds.promoteShort')}
          </button>
          <button
            type="button"
            className="ts-btn ts-btn-sm ts-btn-danger"
            data-testid="builds-rollback-btn"
            onClick={() => setRollbackConfirm(true)}
          >
            {tConsole(locale, 'builds.rollbackShort')}
          </button>
        </div>
      )
    }
  ]

  /** Resolved human project title (R8: names over ids). */
  const projectTitle = resolveBuildProjectTitle(props.projects, props.project ?? '')

  return (
    <div {...(props.attrs as object)} style={props.style} data-testid="console-builds-view">
      <TianshuListPage
        head={
          <TianshuPageHead
            title={projectTitle || tConsole(locale, 'builds.pageTitle')}
            subtitle={
              props.workspace && props.project ? (
                <span className="ts-mono">
                  {props.workspace}/{props.project}
                </span>
              ) : (
                tConsole(locale, 'builds.pageTitle')
              )
            }
            primaryAction={
              <button
                type="button"
                className={isEmpty ? 'ts-btn' : 'ts-btn ts-btn-primary'}
                data-testid="builds-trigger-btn"
                onClick={() => props.onTriggerBuild?.()}
              >
                {tConsole(locale, 'delivery.buildBtn')}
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
            activeTab="builds"
          />
        }
        searchValue={search}
        searchPlaceholder={tConsole(locale, 'builds.searchPlaceholder')}
        searchAriaLabel={tConsole(locale, 'builds.searchPlaceholder')}
        onSearchChange={setSearch}
        filters={filters}
        activeFilter={filter}
        onFilterChange={setFilter}
        countLabel={tConsole(locale, 'list.countTotal').replace('{n}', String(rows.length))}
      >
        <TianshuDataTable
          columns={columns}
          rows={rows}
          rowKey={(row) => row.id ?? 'build'}
          loading={loading}
          loadingAriaLabel={tConsole(locale, 'list.loading')}
          empty={
            <TianshuEmptyState
              title={tConsole(locale, 'builds.emptyTitle')}
              description={tConsole(locale, 'builds.emptyDesc')}
              primaryAction={
                <button
                  type="button"
                  className="ts-btn ts-btn-primary"
                  onClick={() => props.onTriggerBuild?.()}
                >
                  {tConsole(locale, 'delivery.buildBtn')}
                </button>
              }
            />
          }
        />

        {activeBuild !== undefined ? (
          <div className="ts-panel" style={{ display: 'grid', gap: 'var(--s3)' }}>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
              <b style={{ fontSize: '13px' }}>
                {tConsole(locale, 'delivery.logsTitle')} ·{' '}
                <span className="ts-mono">{activeBuild.id}</span>
              </b>
              <button
                type="button"
                className="ts-btn ts-btn-sm ts-btn-ghost"
                onClick={() => setSelectedId('')}
              >
                {tConsole(locale, 'delivery.cancel')}
              </button>
            </div>
            <pre
              className="ts-mono"
              style={{
                margin: 0,
                padding: 'var(--s3)',
                borderRadius: 'var(--r-ctl)',
                border: '1px solid var(--line-soft)',
                background: 'var(--bg)',
                overflowX: 'auto'
              }}
            >
              {activeBuild.logs ?? `${activeBuild.id ?? 'build'}: ${activeBuild.status ?? 'ready'}`}
            </pre>
          </div>
        ) : null}
      </TianshuListPage>

      <TianshuDialog
        open={rollbackConfirm}
        title={tConsole(locale, 'delivery.rollbackConfirmTitle')}
        description={tConsole(locale, 'delivery.rollbackConfirmDesc')}
        onClose={() => setRollbackConfirm(false)}
        footer={
          <>
            <button
              type="button"
              className="ts-btn ts-btn-ghost"
              onClick={() => setRollbackConfirm(false)}
            >
              {tConsole(locale, 'delivery.cancel')}
            </button>
            <button
              type="button"
              className="ts-btn ts-btn-danger"
              data-testid="rollback-confirm-btn"
              onClick={() => {
                setRollbackConfirm(false)
                props.onRollback?.()
              }}
            >
              {tConsole(locale, 'delivery.confirm')}
            </button>
          </>
        }
      >
        <div data-testid="rollback-confirm-dialog" className="ts-muted" style={{ fontSize: '13px' }}>
          {tConsole(locale, 'delivery.rollbackConfirmDesc')}
        </div>
      </TianshuDialog>
    </div>
  )
}
