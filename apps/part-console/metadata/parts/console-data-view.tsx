/**
 * Project data resources & models screen (`console-data-view`) with active tab synced to the URL
 * query parameter (`?tab=resources` | `?tab=models`).
 */
import { useState } from 'react'
import { definePart, type IRootProps } from '@migaia/part-host'
import { navigateTo } from '../helpers/preferences.ts'
import { tConsole } from '../messages/console.ts'

/** One resource or model entry displayed in the data table. */
type IDataUnitRow = {
  readonly id?: string
  readonly kind?: string
  readonly summary?: string
}

/** Props accepted by `ConsoleDataView`. */
type IConsoleDataViewProps = {
  readonly locale?: string
  readonly resources?: readonly IDataUnitRow[]
  readonly models?: readonly IDataUnitRow[]
} & IRootProps

/** Reads initial tab (`resources` | `models`) from `window.location.search`. */
function readTabFromUrl(): 'resources' | 'models' {
  if (typeof globalThis.location !== 'object') return 'resources'
  /** Parsed URL query parameters. */
  const params = new URLSearchParams(globalThis.location.search)
  return params.get('tab') === 'models' ? 'models' : 'resources'
}

/** Switches active tab and updates `?tab=` in the URL without full reload. */
function switchDataTab(
  next: 'resources' | 'models',
  setTab: (value: 'resources' | 'models') => void
): void {
  setTab(next)
  if (typeof globalThis.location !== 'object') return
  /** Current pathname preserved while updating query string. */
  const path = `${globalThis.location.pathname}?tab=${next}`
  navigateTo(path)
}

export default definePart({
  component: 'ConsoleDataView',
  props: {
    locale: 'string',
    resources: 'array',
    models: 'array'
  },
  events: []
})

/** Resources and Models tab panel with URL-synced `?tab=` state. */
export function ConsoleDataView(props: IConsoleDataViewProps) {
  /** Active UI locale. */
  const locale = props.locale === 'en' ? 'en' : 'zh'
  /** Active tab synced with URL `?tab=`. */
  const [tab, setTab] = useState<'resources' | 'models'>(readTabFromUrl)
  /** Active rows for the selected tab. */
  const rows =
    tab === 'models'
      ? Array.isArray(props.models)
        ? props.models
        : []
      : Array.isArray(props.resources)
        ? props.resources
        : []

  return (
    <section
      {...(props.attrs as object)}
      style={props.style}
      className="ts-card"
      data-testid="console-data-view"
    >
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          marginBottom: '16px'
        }}
      >
        <h2 style={{ margin: 0, fontSize: '16px', fontWeight: 600 }}>
          {tConsole(locale, 'data.title')}
        </h2>
        <div style={{ display: 'flex', gap: '6px' }} role="tablist">
          <button
            type="button"
            role="tab"
            aria-selected={tab === 'resources'}
            data-variant={tab === 'resources' ? 'default' : 'outline'}
            onClick={() => switchDataTab('resources', setTab)}
          >
            {tConsole(locale, 'data.tabResources')}
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={tab === 'models'}
            data-variant={tab === 'models' ? 'default' : 'outline'}
            onClick={() => switchDataTab('models', setTab)}
          >
            {tConsole(locale, 'data.tabModels')}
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
          {tab === 'models'
            ? tConsole(locale, 'data.emptyModels')
            : tConsole(locale, 'data.emptyResources')}
        </div>
      ) : (
        <table>
          <thead>
            <tr>
              <th>{tConsole(locale, 'data.colName')}</th>
              <th>{tConsole(locale, 'data.colKind')}</th>
              <th>{tConsole(locale, 'data.colSummary')}</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((row, idx) => (
              <tr key={row.id ?? String(idx)}>
                <td className="t-mono">{row.id ?? '—'}</td>
                <td>{row.kind ?? tab}</td>
                <td>{row.summary ?? '—'}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </section>
  )
}
