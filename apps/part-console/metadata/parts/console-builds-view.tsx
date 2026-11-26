/**
 * Builds status, build logs, and environment pointers panel (`console-builds-view`) with
 * destructive confirmation dialog on production rollback.
 */
import { useState } from 'react'
import { definePart, type IRootProps } from '@migaia/part-host'
import { formatDateTime } from '../helpers/format.ts'
import { tConsole } from '../messages/console.ts'

/** One build record rendered in the builds & environments view. */
type IBuildRow = {
  readonly id?: string
  readonly status?: string
  readonly env?: string
  readonly createdAt?: string | number
  readonly logs?: string
}

/** Props accepted by `ConsoleBuildsView`. */
type IConsoleBuildsViewProps = {
  readonly locale?: string
  readonly builds?: readonly IBuildRow[]
  readonly onTriggerBuild?: () => void
  readonly onPromote?: () => void
  readonly onRollback?: () => void
} & IRootProps

export default definePart({
  component: 'ConsoleBuildsView',
  props: {
    locale: 'string',
    builds: 'array'
  },
  events: ['triggerBuild', 'promote', 'rollback'],
  eventPayloads: {
    triggerBuild: { type: 'shape', fields: { project: 'string' } },
    promote: { type: 'shape', fields: { from: 'string', to: 'string' } },
    rollback: { type: 'shape', fields: { env: 'string' } }
  }
})

/** Isolated builds, logs viewer, and environment pointers panel. */
export function ConsoleBuildsView(props: IConsoleBuildsViewProps) {
  /** Active UI locale. */
  const locale = props.locale === 'en' ? 'en' : 'zh'
  /** Selected build id for log inspection. */
  const [selectedId, setSelectedId] = useState('')
  /** Whether the rollback confirmation dialog is open. */
  const [rollbackConfirm, setRollbackConfirm] = useState(false)
  /** Normalized builds list. */
  const rows = Array.isArray(props.builds) ? props.builds : []
  /** Active build row whose logs are displayed. */
  const activeBuild = rows.find((r) => r.id === selectedId) ?? rows[0]

  return (
    <section
      {...(props.attrs as object)}
      style={props.style}
      className="ts-card"
      data-testid="console-builds-view"
    >
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: '8px',
          marginBottom: '16px'
        }}
      >
        <h2 style={{ margin: 0, fontSize: '16px', fontWeight: 600 }}>
          {tConsole(locale, 'delivery.title')}
        </h2>
        <div style={{ display: 'flex', gap: '8px' }}>
          <button
            type="button"
            className="ts-btn-primary"
            data-variant="default"
            onClick={() => props.onTriggerBuild?.()}
          >
            {tConsole(locale, 'delivery.buildBtn')}
          </button>
          <button type="button" onClick={() => props.onPromote?.()}>
            {tConsole(locale, 'delivery.promoteBtn')}
          </button>
          <button
            type="button"
            data-variant="destructive"
            className="ts-btn-danger"
            onClick={() => setRollbackConfirm(true)}
          >
            {tConsole(locale, 'delivery.rollbackBtn')}
          </button>
        </div>
      </div>

      {rows.length === 0 ? (
        <div
          style={{
            padding: '24px 0',
            textAlign: 'center',
            color: 'var(--muted-foreground)',
            fontSize: '13px'
          }}
        >
          {tConsole(locale, 'delivery.emptyBuilds')}
        </div>
      ) : (
        <table>
          <thead>
            <tr>
              <th>{tConsole(locale, 'delivery.colBuild')}</th>
              <th>{tConsole(locale, 'delivery.colStatus')}</th>
              <th>{tConsole(locale, 'delivery.colEnv')}</th>
              <th>{tConsole(locale, 'delivery.colTime')}</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((row, idx) => {
              const id = row.id ?? String(idx)
              return (
                <tr key={id} style={{ cursor: 'pointer' }} onClick={() => setSelectedId(id)}>
                  <td className="t-mono">{id}</td>
                  <td>{row.status ?? '—'}</td>
                  <td className="t-mono">{row.env ?? 'dev'}</td>
                  <td className="t-tabular">{formatDateTime(row.createdAt, locale)}</td>
                </tr>
              )
            })}
          </tbody>
        </table>
      )}

      {activeBuild !== undefined ? (
        <div style={{ marginTop: '16px' }}>
          <div className="ts-nav-label">{tConsole(locale, 'delivery.logsTitle')}</div>
          <pre
            className="t-mono"
            style={{
              margin: 0,
              padding: '12px',
              borderRadius: '6px',
              border: '1px solid var(--border)',
              background: 'var(--background)',
              fontSize: '12px',
              overflowX: 'auto'
            }}
          >
            {activeBuild.logs ?? `${activeBuild.id ?? 'build'}: ${activeBuild.status ?? 'ready'}`}
          </pre>
        </div>
      ) : null}

      {rollbackConfirm ? (
        <div
          className="ts-palette-backdrop"
          role="alertdialog"
          aria-modal="true"
          data-testid="rollback-confirm-dialog"
        >
          <div className="ts-palette-dialog">
            <h3 style={{ margin: 0, fontSize: '15px', fontWeight: 600 }}>
              {tConsole(locale, 'delivery.rollbackConfirmTitle')}
            </h3>
            <p style={{ margin: '4px 0 12px', fontSize: '13px', color: 'var(--muted-foreground)' }}>
              {tConsole(locale, 'delivery.rollbackConfirmDesc')}
            </p>
            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '8px' }}>
              <button type="button" onClick={() => setRollbackConfirm(false)}>
                {tConsole(locale, 'delivery.cancel')}
              </button>
              <button
                type="button"
                data-variant="destructive"
                className="ts-btn-danger"
                onClick={() => {
                  setRollbackConfirm(false)
                  props.onRollback?.()
                }}
              >
                {tConsole(locale, 'delivery.confirm')}
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </section>
  )
}
