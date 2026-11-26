/**
 * Project version history panel (`console-history-view`): lists named project versions with `Intl`
 * timestamps and tabular hashes, saves new named versions, and restores with confirmation.
 */
import { useState, type FormEvent } from 'react'
import { definePart, type IRootProps } from '@migaia/part-host'
import { formatDateTime } from '../helpers/format.ts'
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
  readonly locale?: string
  readonly versions?: readonly IVersionRow[]
  readonly onSaveVersion?: (name: string) => void
  readonly onRestoreVersion?: (versionId: string) => void
} & IRootProps

/** Handles saving a new named version from the form submit event. */
function submitVersionForm(
  event: FormEvent<HTMLFormElement>,
  name: string,
  setName: (next: string) => void,
  onSaveVersion?: (name: string) => void
): void {
  event.preventDefault()
  /** Trimmed version label. */
  const trimmed = name.trim()
  if (trimmed === '') return
  onSaveVersion?.(trimmed)
  setName('')
}

export default definePart({
  component: 'ConsoleHistoryView',
  props: {
    locale: 'string',
    versions: 'array'
  },
  events: ['saveVersion', 'restoreVersion'],
  eventPayloads: {
    saveVersion: { type: 'shape', fields: { name: 'string' } },
    restoreVersion: { type: 'shape', fields: { versionId: 'string' } }
  }
})

/** Named project versions / checkpoints screen with destructive restore confirmation. */
export function ConsoleHistoryView(props: IConsoleHistoryViewProps) {
  /** Active UI locale. */
  const locale = props.locale === 'en' ? 'en' : 'zh'
  /** New version name draft. */
  const [versionName, setVersionName] = useState('')
  /** Version id awaiting destructive restore confirmation. */
  const [confirmId, setConfirmId] = useState<string | undefined>(undefined)
  /** Normalized versions list. */
  const rows = Array.isArray(props.versions) ? props.versions : []

  return (
    <section
      {...(props.attrs as object)}
      style={props.style}
      className="ts-card"
      data-testid="console-history-view"
    >
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: '12px',
          marginBottom: '16px'
        }}
      >
        <h2 style={{ margin: 0, fontSize: '16px', fontWeight: 600 }}>
          {tConsole(locale, 'history.title')}
        </h2>
        <form
          style={{ display: 'flex', gap: '8px', alignItems: 'center' }}
          onSubmit={(e) => submitVersionForm(e, versionName, setVersionName, props.onSaveVersion)}
        >
          <input
            type="text"
            value={versionName}
            placeholder={tConsole(locale, 'history.namePlaceholder')}
            style={{ width: '200px' }}
            onChange={(e) => setVersionName(e.target.value)}
          />
          <button type="submit" className="ts-btn-primary" data-variant="default">
            {tConsole(locale, 'history.createBtn')}
          </button>
        </form>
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
          {tConsole(locale, 'history.empty')}
        </div>
      ) : (
        <table>
          <thead>
            <tr>
              <th>{tConsole(locale, 'history.colVersion')}</th>
              <th>{tConsole(locale, 'history.colHash')}</th>
              <th>{tConsole(locale, 'history.colTime')}</th>
              <th />
            </tr>
          </thead>
          <tbody>
            {rows.map((row, idx) => {
              const id = row.id ?? row.name ?? String(idx)
              return (
                <tr key={id}>
                  <td>{row.name ?? id}</td>
                  <td className="t-mono t-tabular">{row.hash ?? '—'}</td>
                  <td className="t-tabular">{formatDateTime(row.createdAt, locale)}</td>
                  <td style={{ textAlign: 'right' }}>
                    <button
                      type="button"
                      data-variant="destructive"
                      onClick={() => setConfirmId(id)}
                    >
                      {tConsole(locale, 'history.restoreBtn')}
                    </button>
                  </td>
                </tr>
              )
            })}
          </tbody>
        </table>
      )}

      {confirmId !== undefined ? (
        <div
          className="ts-palette-backdrop"
          role="alertdialog"
          aria-modal="true"
          data-testid="restore-confirm-dialog"
        >
          <div className="ts-palette-dialog">
            <h3 style={{ margin: 0, fontSize: '15px', fontWeight: 600 }}>
              {tConsole(locale, 'history.restoreConfirmTitle')}
            </h3>
            <p style={{ margin: '4px 0 12px', fontSize: '13px', color: 'var(--muted-foreground)' }}>
              {tConsole(locale, 'history.restoreConfirmDesc')}
            </p>
            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '8px' }}>
              <button type="button" onClick={() => setConfirmId(undefined)}>
                {tConsole(locale, 'delivery.cancel')}
              </button>
              <button
                type="button"
                data-variant="destructive"
                className="ts-btn-danger"
                onClick={() => {
                  props.onRestoreVersion?.(confirmId)
                  setConfirmId(undefined)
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
