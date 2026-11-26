/** Normative Project Data Resources & Models list view (`console-data-view`). */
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
import { filterDataUnits, type IDataUnitRow } from '../helpers/list-views-data.ts'
import { navigateTo } from '../helpers/preferences.ts'
import { ConsoleProjectTabs } from '../helpers/project-tabs.tsx'
import { tConsole } from '../messages/console.ts'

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
  return new URLSearchParams(globalThis.location.search).get('tab') === 'models' ? 'models' : 'resources'
}

export default definePart({
  component: 'ConsoleDataView',
  props: { tenant: 'string', workspace: 'string', project: 'string', locale: 'string', resources: 'array', models: 'array', status: 'string' },
  events: []
})

/** Normative resources & models list page with URL-synced segmented filter. */
export function ConsoleDataView(props: IConsoleDataViewProps) {
  const locale = props.locale === 'en' ? 'en' : 'zh'
  const [tab, setTab] = useState<'resources' | 'models'>(readTabFromUrl)
  const [search, setSearch] = useState('')
  const allRows = tab === 'models' ? (Array.isArray(props.models) ? props.models : []) : (Array.isArray(props.resources) ? props.resources : [])
  const rows = filterDataUnits(allRows, search)
  const loading = props.status === 'loading'
  const filters: readonly ITianshuListFilter[] = [
    { id: 'resources', label: tConsole(locale, 'data.tabResources') },
    { id: 'models', label: tConsole(locale, 'data.tabModels') }
  ]
  const columns: readonly ITianshuTableColumn<IDataUnitRow>[] = [
    { id: 'id', header: tConsole(locale, 'data.colName'), mono: true, render: (row) => row.id ?? '—' },
    { id: 'kind', header: tConsole(locale, 'data.colKind'), render: (row) => <span className="ts-tag">{row.kind ?? tab}</span> },
    { id: 'summary', header: tConsole(locale, 'data.colSummary'), muted: true, render: (row) => row.summary ?? '—' }
  ]
  const emptyDesc = tab === 'models' ? tConsole(locale, 'data.emptyModels') : tConsole(locale, 'data.emptyResources')

  return (
    <div {...(props.attrs as object)} style={props.style} data-testid="console-data-view">
      <TianshuListPage
        head={
          <TianshuPageHead
            title={props.project || tConsole(locale, 'data.title')}
            subtitle={props.workspace && props.project ? <span className="ts-mono">{props.workspace}/{props.project}</span> : tConsole(locale, 'data.title')}
          />
        }
        tabs={<ConsoleProjectTabs tenant={props.tenant ?? ''} workspace={props.workspace ?? ''} project={props.project ?? ''} locale={locale} activeTab="data" />}
        searchValue={search}
        searchPlaceholder={tConsole(locale, 'data.searchPlaceholder')}
        searchAriaLabel={tConsole(locale, 'data.searchPlaceholder')}
        onSearchChange={setSearch}
        filters={filters}
        activeFilter={tab}
        onFilterChange={(id) => {
          const next: 'resources' | 'models' = id === 'models' ? 'models' : 'resources'
          setTab(next)
          if (typeof globalThis.location === 'object') navigateTo(`${globalThis.location.pathname}?tab=${next}`)
        }}
        countLabel={tConsole(locale, 'list.countTotal').replace('{n}', String(rows.length))}
      >
        <TianshuDataTable
          columns={columns}
          rows={rows}
          rowKey={(row) => row.id ?? 'data-unit'}
          loading={loading}
          loadingAriaLabel={tConsole(locale, 'list.loading')}
          empty={<TianshuEmptyState title={tConsole(locale, 'data.title')} description={emptyDesc} />}
        />
      </TianshuListPage>
    </div>
  )
}
