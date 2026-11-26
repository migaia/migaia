/** Normative Materials & Shared Libraries list view (`console-materials-view`). */
import { useState, type FormEvent } from 'react'
import { definePart, type IRootProps } from '@migaia/part-host'
import {
  TianshuDataTable,
  TianshuDialog,
  TianshuEmptyState,
  TianshuFormField,
  TianshuListPage,
  TianshuPageHead,
  type ITianshuListFilter,
  type ITianshuTableColumn
} from '@migaia/part-plugin-shadcn'
import { filterMaterials, type IMaterialRow } from '../helpers/list-views-data.ts'
import { ConsoleProjectTabs } from '../helpers/project-tabs.tsx'
import { tConsole } from '../messages/console.ts'

/** Props accepted by `ConsoleMaterialsView`. */
type IConsoleMaterialsViewProps = {
  readonly tenant?: string
  readonly workspace?: string
  readonly project?: string
  readonly locale?: string
  readonly items?: readonly IMaterialRow[]
  readonly status?: string
  readonly newLibraryId?: string
  readonly newLibraryScope?: string
  readonly onLibraryIdChange?: (value: string) => void
  readonly onLibraryScopeChange?: (value: string) => void
  readonly onCreateLibrary?: () => void
} & IRootProps

/** Submits the Create Material Library dialog cleanly. */
function submitLibraryDialog(event: FormEvent<HTMLFormElement>, props: IConsoleMaterialsViewProps, setOpen: (open: boolean) => void): void {
  event.preventDefault()
  if ((props.newLibraryId ?? '').trim() === '') return
  setOpen(false)
  props.onCreateLibrary?.()
}

export default definePart({
  component: 'ConsoleMaterialsView',
  props: { tenant: 'string', workspace: 'string', project: 'string', locale: 'string', items: 'array', status: 'string', newLibraryId: 'string', newLibraryScope: 'string' },
  events: ['libraryIdChange', 'libraryScopeChange', 'createLibrary'],
  eventPayloads: { libraryIdChange: 'string', libraryScopeChange: 'string', createLibrary: { type: 'shape', fields: {} } }
})

/** Normative project materials & shared libraries list page. */
export function ConsoleMaterialsView(props: IConsoleMaterialsViewProps) {
  const locale = props.locale === 'en' ? 'en' : 'zh'
  const [search, setSearch] = useState('')
  const [scopeFilter, setScopeFilter] = useState('all')
  const [createOpen, setCreateOpen] = useState(false)
  const allRows = Array.isArray(props.items) ? props.items : []
  const rows = filterMaterials(allRows, search, scopeFilter)
  const loading = props.status === 'loading'
  const isEmpty = !loading && allRows.length === 0
  const headBtnClass = isEmpty || createOpen ? 'ts-btn' : 'ts-btn ts-btn-primary'
  const emptyBtnClass = createOpen ? 'ts-btn' : 'ts-btn ts-btn-primary'
  const filters: readonly ITianshuListFilter[] = [
    { id: 'all', label: tConsole(locale, 'materials.filterAll') },
    { id: 'platform', label: tConsole(locale, 'materials.filterPlatform') },
    { id: 'tenant', label: tConsole(locale, 'materials.filterTenant') },
    { id: 'workspace', label: tConsole(locale, 'materials.filterWorkspace') }
  ]
  const columns: readonly ITianshuTableColumn<IMaterialRow>[] = [
    { id: 'id', header: tConsole(locale, 'materials.colId'), mono: true, render: (row) => row.id ?? row.name ?? '—' },
    { id: 'scope', header: tConsole(locale, 'materials.colScope'), render: (row) => <span className="ts-tag"><span className="ts-dot ts-dot-ok" />{row.scope ?? 'workspace'}</span> },
    { id: 'kind', header: tConsole(locale, 'materials.colKind'), muted: true, render: (row) => row.kind ?? 'library' }
  ]

  return (
    <div {...(props.attrs as object)} style={props.style} data-testid="console-materials-view">
      <TianshuListPage
        head={
          <TianshuPageHead
            title={props.project || tConsole(locale, 'material.title')}
            subtitle={props.workspace && props.project ? <span className="ts-mono">{props.workspace}/{props.project}</span> : tConsole(locale, 'material.title')}
            primaryAction={<button type="button" className={headBtnClass} data-testid="materials-create-btn" onClick={() => setCreateOpen(true)}>{tConsole(locale, 'material.createLibBtn')}</button>}
          />
        }
        tabs={<ConsoleProjectTabs tenant={props.tenant ?? ''} workspace={props.workspace ?? ''} project={props.project ?? ''} locale={locale} activeTab="materials" />}
        searchValue={search}
        searchPlaceholder={tConsole(locale, 'materials.searchPlaceholder')}
        searchAriaLabel={tConsole(locale, 'materials.searchPlaceholder')}
        onSearchChange={setSearch}
        filters={filters}
        activeFilter={scopeFilter}
        onFilterChange={setScopeFilter}
        countLabel={tConsole(locale, 'list.countTotal').replace('{n}', String(rows.length))}
      >
        <TianshuDataTable
          columns={columns}
          rows={rows}
          rowKey={(row) => row.id ?? row.name ?? 'mat'}
          loading={loading}
          loadingAriaLabel={tConsole(locale, 'list.loading')}
          empty={
            <TianshuEmptyState
              title={tConsole(locale, 'material.title')}
              description={tConsole(locale, 'materials.empty')}
              primaryAction={<button type="button" className={emptyBtnClass} onClick={() => setCreateOpen(true)}>{tConsole(locale, 'material.createLibBtn')}</button>}
            />
          }
        />
      </TianshuListPage>
      <TianshuDialog
        open={createOpen}
        title={tConsole(locale, 'material.createLibBtn')}
        description={tConsole(locale, 'materials.createDialogDesc')}
        onClose={() => setCreateOpen(false)}
        footer={
          <>
            <button type="button" className="ts-btn ts-btn-ghost" onClick={() => setCreateOpen(false)}>{tConsole(locale, 'delivery.cancel')}</button>
            <button type="submit" form="create-library-dialog-form" className="ts-btn ts-btn-primary">{tConsole(locale, 'material.createLibBtn')}</button>
          </>
        }
      >
        <form id="create-library-dialog-form" style={{ display: 'grid', gap: 'var(--s5)' }} onSubmit={(e) => submitLibraryDialog(e, props, setCreateOpen)}>
          <TianshuFormField label={tConsole(locale, 'materials.idLabel')}>
            <input type="text" className="ts-input ts-mono" placeholder={tConsole(locale, 'materials.idExample')} value={props.newLibraryId ?? ''} onChange={(e) => props.onLibraryIdChange?.(e.target.value)} />
          </TianshuFormField>
          <TianshuFormField label={tConsole(locale, 'materials.scopeLabel')}>
            <select className="ts-input" value={props.newLibraryScope || 'workspace'} onChange={(e) => props.onLibraryScopeChange?.(e.target.value)}>
              <option value="platform">{tConsole(locale, 'materials.filterPlatform')}</option>
              <option value="tenant">{tConsole(locale, 'materials.filterTenant')}</option>
              <option value="workspace">{tConsole(locale, 'materials.filterWorkspace')}</option>
            </select>
          </TianshuFormField>
        </form>
      </TianshuDialog>
    </div>
  )
}
