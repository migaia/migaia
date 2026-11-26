/**
 * Normative Tenant Audit Log list page (`console-audit-view`) built on `TianshuListPage`,
 * `TianshuDataTable`, `TianshuPageHead`, and `TianshuEmptyState` with search, tabular timestamps,
 * and monospace actor/target identifiers.
 */
import { useState } from 'react'
import { definePart, type IRootProps } from '@migaia/part-host'
import {
  TianshuDataTable,
  TianshuEmptyState,
  TianshuListPage,
  TianshuPageHead,
  type ITianshuTableColumn
} from '@migaia/part-plugin-shadcn'
import { formatAuditSentence, formatRelativeTime } from '../helpers/format.ts'
import { tConsole } from '../messages/console.ts'

/** One audit event row returned by `audit.list`. */
type IAuditRow = {
  readonly id?: string
  readonly at?: string | number
  readonly time?: string | number
  readonly actor?: string
  readonly action?: string
  readonly command?: string
  readonly target?: string
  readonly project?: string
  readonly workspace?: string
}

/** Props accepted by `ConsoleAuditView`. */
type IConsoleAuditViewProps = {
  readonly locale?: string
  readonly rows?: readonly IAuditRow[]
  readonly status?: string
} & IRootProps

/** Filters audit rows by search text in O(n). */
function filterAuditRows(rows: readonly IAuditRow[], query: string): readonly IAuditRow[] {
  const q = query.trim().toLowerCase()
  if (q === '') return rows
  const out: IAuditRow[] = []
  for (const row of rows) {
    const hay =
      `${row.actor ?? ''} ${row.action ?? ''} ${row.command ?? ''} ${row.target ?? ''} ${row.project ?? ''} ${row.workspace ?? ''}`.toLowerCase()
    if (hay.includes(q)) out.push(row)
  }
  return out
}

export default definePart({
  component: 'ConsoleAuditView',
  props: {
    locale: 'string',
    rows: 'array',
    status: 'string'
  },
  events: []
})

/** Normative tenant audit log list page. */
export function ConsoleAuditView(props: IConsoleAuditViewProps) {
  /** Active UI locale. */
  const locale = props.locale === 'en' ? 'en' : 'zh'
  /** Search query text. */
  const [search, setSearch] = useState('')
  /** Normalized audit rows. */
  const allRows = Array.isArray(props.rows) ? props.rows : []
  /** Filtered audit rows. */
  const rows = filterAuditRows(allRows, search)
  /** Whether the resource is currently loading. */
  const loading = props.status === 'loading'

  /** Table columns for audit events (R4: localized sentences + relative time with tooltip). */
  const columns: readonly ITianshuTableColumn<IAuditRow>[] = [
    {
      id: 'time',
      header: tConsole(locale, 'audit.colTime'),
      numeric: true,
      muted: true,
      render: (row) => {
        const rel = formatRelativeTime(row.at ?? row.time, locale)
        return <span title={rel.absolute || undefined}>{rel.relative}</span>
      }
    },
    {
      id: 'action',
      header: tConsole(locale, 'audit.colAction'),
      render: (row) => (
        <span className="ts-tag">
          <span className="ts-dot ts-dot-ok" />
          {formatAuditSentence(row, locale)}
        </span>
      )
    },
    {
      id: 'target',
      header: tConsole(locale, 'audit.colTarget'),
      mono: true,
      render: (row) => row.target ?? row.project ?? row.workspace ?? '—'
    }
  ]

  return (
    <div {...(props.attrs as object)} style={props.style} data-testid="console-audit-view">
      <TianshuListPage
        head={<TianshuPageHead title={tConsole(locale, 'audit.title')} />}
        searchValue={search}
        searchPlaceholder={tConsole(locale, 'audit.searchPlaceholder')}
        searchAriaLabel={tConsole(locale, 'audit.searchPlaceholder')}
        onSearchChange={setSearch}
        countLabel={tConsole(locale, 'list.countTotal').replace('{n}', String(rows.length))}
      >
        <TianshuDataTable
          columns={columns}
          rows={rows}
          rowKey={(row) => row.id ?? `${row.at ?? row.time ?? 'evt'}-${row.command ?? row.action ?? ''}`}
          loading={loading}
          loadingAriaLabel={tConsole(locale, 'list.loading')}
          empty={
            <TianshuEmptyState
              title={tConsole(locale, 'audit.title')}
              description={tConsole(locale, 'audit.empty')}
            />
          }
        />
      </TianshuListPage>
    </div>
  )
}
