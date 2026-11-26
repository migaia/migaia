/**
 * Normative Project Data Resources & Models list page (`console-data-view`) built on
 * `TianshuListPage`, `TianshuDataTable`, `TianshuPageHead`, and `TianshuEmptyState` with segmented
 * filter synced to `?tab=resources` | `?tab=models`.
 */
import { useState } from 'react'
import { definePart, type IRootProps } from '@migaia/part-host'
import {
  TianshuDataTable,
  TianshuEmptyState,
  TianshuListPage,
  TianshuPageHead,
  type ITianshuListFilter,
  type ITianshuTableColumn
} from '@migaia/part-plugin-shadcn'
import { navigateTo } from '../helpers/preferences.ts'
import { ConsoleProjectTabs } from '../helpers/project-tabs.tsx'
import { tConsole } from '../messages/console.ts'

/** One resource or model entry displayed in the data table. */
type IDataUnitRow = {
  readonly id?: string
  readonly kind?: string
  readonly summary?: string
}

/** Props accepted by `ConsoleDataView`. */
type IConsoleDataViewProps = {
  readonly tenant?: string
  readonly workspace?: string
  readonly project?: string
  readonly locale?: string
  readonly resources?: readonly IDataUnitRow[]
  readonly models?: readonly IDataUnitRow[]
  readonly status?: string
} & IRootProps

/** Reads initial tab (`resources` | `models`) from `window.location.search`. */
function readTabFromUrl(): 'resources' | 'models' {
  if (typeof globalThis.location !== 'object') return 'resources'
  const params = new URLSearchParams(globalThis.location.search)
  return params.get('tab') === 'models' ? 'models' : 'resources'
}

/** Switches active filter and updates `?tab=` in the URL without full reload. */
function switchDataTab(
  nextId: string,
  setTab: (value: 'resources' | 'models') => void
): void {
  const next: 'resources' | 'models' = nextId === 'models' ? 'models' : 'resources'
  setTab(next)
  if (typeof globalThis.location !== 'object') return
  const path = `${globalThis.location.pathname}?tab=${next}`
  navigateTo(path)
}

/** Filters data unit rows by id, kind, or summary in O(n). */
function filterDataUnits(rows: readonly IDataUnitRow[], query: string): readonly IDataUnitRow[] {
  const q = query.trim().toLowerCase()
  if (q === '') return rows
  const out: IDataUnitRow[] = []
  for (const row of rows) {
    const hay = `${row.id ?? ''} ${row.kind ?? ''} ${row.summary ?? ''}`.toLowerCase()
    if (hay.includes(q)) out.push(row)
  }
  return out
}

export default definePart({
  component: 'ConsoleDataView',
  props: {
    tenant: 'string',
    workspace: 'string',
    project: 'string',
    locale: 'string',
    resources: 'array',
    models: 'array',
    status: 'string'
  },
  events: []
})

/** Normative resources & models list page with URL-synced segmented filter. */
export function ConsoleDataView(props: IConsoleDataViewProps) {
  /** Active UI locale. */
  const locale = props.locale === 'en' ? 'en' : 'zh'
  /** Active tab synced with URL `?tab=`. */
  const [tab, setTab] = useState<'resources' | 'models'>(readTabFromUrl)
  /** Search query text. */
  const [search, setSearch] = useState('')
  /** Active rows for the selected tab. */
  const allRows =
    tab === 'models'
      ? Array.isArray(props.models)
        ? props.models
        : []
      : Array.isArray(props.resources)
        ? props.resources
        : []
  /** Filtered rows. */
  const rows = filterDataUnits(allRows, search)
  /** Whether the resource is currently loading. */
  const loading = props.status === 'loading'

  /** Segmented filter tabs (`resources` | `models`). */
  const filters: readonly ITianshuListFilter[] = [
    { id: 'resources', label: tConsole(locale, 'data.tabResources') },
    { id: 'models', label: tConsole(locale, 'data.tabModels') }
  ]

  /** Table columns for data units. */
  const columns: readonly ITianshuTableColumn<IDataUnitRow>[] = [
    {
      id: 'id',
      header: tConsole(locale, 'data.colName'),
      mono: true,
      render: (row) => row.id ?? '—'
    },
    {
      id: 'kind',
      header: tConsole(locale, 'data.colKind'),
      render: (row) => <span className="ts-tag">{row.kind ?? tab}</span>
    },
    {
      id: 'summary',
      header: tConsole(locale, 'data.colSummary'),
      muted: true,
      render: (row) => row.summary ?? '—'
    }
  ]

  return (
    <div {...(props.attrs as object)} style={props.style} data-testid="console-data-view">
      <TianshuListPage
        head={
          <TianshuPageHead
            title={props.project || tConsole(locale, 'data.title')}
            subtitle={
              props.workspace && props.project ? (
                <span className="ts-mono">
                  {props.workspace}/{props.project}
                </span>
              ) : (
                tConsole(locale, 'data.title')
              )
            }
          />
        }
        tabs={
          <ConsoleProjectTabs
            tenant={props.tenant ?? ''}
            workspace={props.workspace ?? ''}
            project={props.project ?? ''}
            locale={locale}
            activeTab="data"
          />
        }
        searchValue={search}
        searchPlaceholder={tConsole(locale, 'data.searchPlaceholder')}
        searchAriaLabel={tConsole(locale, 'data.searchPlaceholder')}
        onSearchChange={setSearch}
        filters={filters}
        activeFilter={tab}
        onFilterChange={(id) => switchDataTab(id, setTab)}
        countLabel={tConsole(locale, 'list.countTotal').replace('{n}', String(rows.length))}
      >
        <TianshuDataTable
          columns={columns}
          rows={rows}
          rowKey={(row) => row.id ?? 'data-unit'}
          loading={loading}
          loadingAriaLabel={tConsole(locale, 'list.loading')}
          empty={
            <TianshuEmptyState
              title={tConsole(locale, 'data.title')}
              description={
                tab === 'models'
                  ? tConsole(locale, 'data.emptyModels')
                  : tConsole(locale, 'data.emptyResources')
              }
            />
          }
        />
      </TianshuListPage>
    </div>
  )
}
