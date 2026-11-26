/** Tenant-scoped audit log screen (`console-audit-view`) with localized columns and `Intl` dates. */
import { definePart, type IRootProps } from '@migaia/part-host'
import { formatDateTime } from '../helpers/format.ts'
import { tConsole } from '../messages/console.ts'

/** One audit event row returned by `audit.list`. */
type IAuditRow = {
  readonly id?: string
  readonly at?: string | number
  readonly time?: string | number
  readonly actor?: string
  readonly action?: string
  readonly target?: string
}

/** Props accepted by `ConsoleAuditView`. */
type IConsoleAuditViewProps = {
  readonly locale?: string
  readonly rows?: readonly IAuditRow[]
} & IRootProps

export default definePart({
  component: 'ConsoleAuditView',
  props: {
    locale: 'string',
    rows: 'array'
  },
  events: []
})

/** Localized tenant audit log table with `Intl.DateTimeFormat` timestamps. */
export function ConsoleAuditView(props: IConsoleAuditViewProps) {
  /** Active UI locale. */
  const locale = props.locale === 'en' ? 'en' : 'zh'
  /** Normalized audit rows. */
  const rows = Array.isArray(props.rows) ? props.rows : []

  return (
    <section
      {...(props.attrs as object)}
      style={props.style}
      className="ts-card"
      data-testid="console-audit-view"
    >
      <h2 style={{ margin: '0 0 16px', fontSize: '16px', fontWeight: 600 }}>
        {tConsole(locale, 'audit.title')}
      </h2>
      {rows.length === 0 ? (
        <div
          style={{
            padding: '24px 0',
            textAlign: 'center',
            color: 'var(--muted-foreground)',
            fontSize: '13px'
          }}
        >
          {tConsole(locale, 'audit.empty')}
        </div>
      ) : (
        <table>
          <thead>
            <tr>
              <th>{tConsole(locale, 'audit.colTime')}</th>
              <th>{tConsole(locale, 'audit.colActor')}</th>
              <th>{tConsole(locale, 'audit.colAction')}</th>
              <th>{tConsole(locale, 'audit.colTarget')}</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((row, idx) => (
              <tr key={row.id ?? String(idx)}>
                <td className="t-tabular">{formatDateTime(row.at ?? row.time, locale)}</td>
                <td className="t-mono">{row.actor ?? '—'}</td>
                <td>{row.action ?? '—'}</td>
                <td className="t-mono">{row.target ?? '—'}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </section>
  )
}
