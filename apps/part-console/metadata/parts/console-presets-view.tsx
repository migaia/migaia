/** Normative Tenant Presets list view (`console-presets-view`). */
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
import { derivePresetSlug, filterPresets, type IPresetRow } from '../helpers/list-views-data.ts'
import { DISCLOSURE_BTN_STYLE } from '../helpers/project-map-data.ts'
import { tConsole } from '../messages/console.ts'

/** Props accepted by `ConsolePresetsView`. */
type IConsolePresetsViewProps = {
  readonly locale?: string
  readonly presets?: readonly IPresetRow[]
  readonly status?: string
  readonly presetId?: string
  readonly presetName?: string
  readonly presetStyle?: string
  readonly presetBaseColor?: string
  readonly presetRadius?: string
  readonly onPresetIdChange?: (val: string) => void
  readonly onPresetNameChange?: (val: string) => void
  readonly onPresetStyleChange?: (val: string) => void
  readonly onPresetBaseColorChange?: (val: string) => void
  readonly onPresetRadiusChange?: (val: string) => void
  readonly onCreatePreset?: () => void
} & IRootProps

/** Submits the Create Preset dialog cleanly. */
function submitPresetDialog(event: FormEvent<HTMLFormElement>, props: IConsolePresetsViewProps, setOpen: (open: boolean) => void): void {
  event.preventDefault()
  const name = (props.presetName ?? '').trim()
  if (name === '' && (props.presetId ?? '').trim() === '') return
  if ((props.presetId ?? '').trim() === '' && name !== '') props.onPresetIdChange?.(derivePresetSlug(name))
  setOpen(false)
  props.onCreatePreset?.()
}

export default definePart({
  component: 'ConsolePresetsView',
  props: { locale: 'string', presets: 'array', status: 'string', presetId: 'string', presetName: 'string', presetStyle: 'string', presetBaseColor: 'string', presetRadius: 'string' },
  events: ['presetIdChange', 'presetNameChange', 'presetStyleChange', 'presetBaseColorChange', 'presetRadiusChange', 'createPreset'],
  eventPayloads: {
    presetIdChange: 'string',
    presetNameChange: 'string',
    presetStyleChange: 'string',
    presetBaseColorChange: 'string',
    presetRadiusChange: 'string',
    createPreset: { type: 'shape', fields: {} }
  }
})

/** Normative tenant project presets list page with Create Preset dialog. */
export function ConsolePresetsView(props: IConsolePresetsViewProps) {
  const locale = props.locale === 'en' ? 'en' : 'zh'
  const [search, setSearch] = useState('')
  const [createOpen, setCreateOpen] = useState(false)
  const [advancedOpen, setAdvancedOpen] = useState(false)
  const allRows = Array.isArray(props.presets) ? props.presets : []
  const rows = filterPresets(allRows, search)
  const loading = props.status === 'loading'
  const isEmpty = !loading && allRows.length === 0
  const headBtnClass = isEmpty || createOpen ? 'ts-btn' : 'ts-btn ts-btn-primary'
  const emptyBtnClass = createOpen ? 'ts-btn' : 'ts-btn ts-btn-primary'
  const previewSlug = (props.presetId ?? '').trim() || ((props.presetName ?? '').trim() !== '' ? derivePresetSlug(props.presetName ?? '') : 'custom-preset')
  const columns: readonly ITianshuTableColumn<IPresetRow>[] = [
    { id: 'id', header: tConsole(locale, 'presets.colId'), mono: true, render: (row) => row.id ?? '—' },
    { id: 'name', header: tConsole(locale, 'presets.colName'), render: (row) => <b>{row.name ?? row.id ?? '—'}</b> },
    { id: 'version', header: tConsole(locale, 'presets.colVersion'), numeric: true, muted: true, render: (row) => row.version ?? '1.0.0' },
    { id: 'scope', header: tConsole(locale, 'presets.colScope'), render: (row) => <span className="ts-tag"><span className="ts-dot ts-dot-ok" />{row.scope ?? 'tenant'}</span> }
  ]

  return (
    <div {...(props.attrs as object)} style={props.style} data-testid="console-presets-view">
      <TianshuListPage
        head={
          <TianshuPageHead
            title={tConsole(locale, 'preset.title')}
            primaryAction={<button type="button" className={headBtnClass} data-testid="presets-create-btn" onClick={() => { setAdvancedOpen(false); setCreateOpen(true) }}>{tConsole(locale, 'preset.createBtn')}</button>}
          />
        }
        searchValue={search}
        searchPlaceholder={tConsole(locale, 'presets.searchPlaceholder')}
        searchAriaLabel={tConsole(locale, 'presets.searchPlaceholder')}
        onSearchChange={setSearch}
        countLabel={tConsole(locale, 'list.countTotal').replace('{n}', String(rows.length))}
      >
        <TianshuDataTable
          columns={columns}
          rows={rows}
          rowKey={(row) => row.id ?? row.name ?? 'preset'}
          loading={loading}
          loadingAriaLabel={tConsole(locale, 'list.loading')}
          empty={
            <TianshuEmptyState
              title={tConsole(locale, 'preset.title')}
              description={tConsole(locale, 'presets.empty')}
              primaryAction={<button type="button" className={emptyBtnClass} onClick={() => { setAdvancedOpen(false); setCreateOpen(true) }}>{tConsole(locale, 'preset.createBtn')}</button>}
            />
          }
        />
      </TianshuListPage>
      <TianshuDialog
        open={createOpen}
        title={tConsole(locale, 'preset.createBtn')}
        description={tConsole(locale, 'presets.createDialogDesc')}
        onClose={() => setCreateOpen(false)}
        footer={
          <>
            <button type="button" className="ts-btn ts-btn-ghost" onClick={() => setCreateOpen(false)}>{tConsole(locale, 'delivery.cancel')}</button>
            <button type="submit" form="create-preset-dialog-form" className="ts-btn ts-btn-primary">{tConsole(locale, 'preset.createBtn')}</button>
          </>
        }
      >
        <form id="create-preset-dialog-form" style={{ display: 'grid', gap: 'var(--s5)' }} onSubmit={(e) => submitPresetDialog(e, props, setCreateOpen)}>
          <TianshuFormField label={tConsole(locale, 'presets.nameLabel')}>
            <input type="text" className="ts-input" placeholder={tConsole(locale, 'presets.nameExample')} value={props.presetName ?? ''} onChange={(e) => { props.onPresetNameChange?.(e.target.value); props.onPresetIdChange?.(derivePresetSlug(e.target.value)) }} />
          </TianshuFormField>
          <TianshuFormField label={tConsole(locale, 'presets.styleLabel')}>
            <input type="text" className="ts-input" placeholder={tConsole(locale, 'presets.styleExample')} value={props.presetStyle ?? ''} onChange={(e) => props.onPresetStyleChange?.(e.target.value)} />
          </TianshuFormField>
          <TianshuFormField label={tConsole(locale, 'presets.baseColorLabel')}>
            <input type="text" className="ts-input" placeholder={tConsole(locale, 'presets.baseColorExample')} value={props.presetBaseColor ?? ''} onChange={(e) => props.onPresetBaseColorChange?.(e.target.value)} />
          </TianshuFormField>
          <TianshuFormField label={tConsole(locale, 'presets.radiusLabel')}>
            <input type="text" className="ts-input" placeholder={tConsole(locale, 'presets.radiusExample')} value={props.presetRadius ?? ''} onChange={(e) => props.onPresetRadiusChange?.(e.target.value)} />
          </TianshuFormField>
          <button type="button" style={DISCLOSURE_BTN_STYLE} className="ts-disclosure-btn" onClick={() => setAdvancedOpen((open) => !open)}>
            <span>{tConsole(locale, 'dialog.advancedSlugPrefix')}</span>
            <span className="ts-mono">{previewSlug}</span>
            <span>· {tConsole(locale, 'dialog.advancedEdit')}</span>
          </button>
          {advancedOpen ? (
            <TianshuFormField label={tConsole(locale, 'presets.idLabel')}>
              <input type="text" className="ts-input ts-mono" placeholder={tConsole(locale, 'presets.idExample')} value={props.presetId ?? ''} onChange={(e) => props.onPresetIdChange?.(e.target.value)} />
            </TianshuFormField>
          ) : null}
        </form>
      </TianshuDialog>
    </div>
  )
}
