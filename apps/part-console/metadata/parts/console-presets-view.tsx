/**
 * Normative Tenant Presets list page (`console-presets-view`) built on `TianshuListPage`,
 * `TianshuDataTable`, `TianshuPageHead`, `TianshuEmptyState`, and `TianshuDialog` (replacing the
 * legacy stacked 5-input inline form).
 */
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
import { tConsole } from '../messages/console.ts'

/** One project preset entry. */
type IPresetRow = {
  readonly id?: string
  readonly name?: string
  readonly version?: string
  readonly scope?: string
}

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

/** Derives a lowercase preset identifier slug from a display name. */
function derivePresetSlug(name: string): string {
  const ascii = name
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
  return ascii.length >= 2 ? ascii : 'custom-preset'
}

/** Filters presets by search query in O(n). */
function filterPresets(rows: readonly IPresetRow[], query: string): readonly IPresetRow[] {
  const q = query.trim().toLowerCase()
  if (q === '') return rows
  const out: IPresetRow[] = []
  for (const row of rows) {
    const hay = `${row.id ?? ''} ${row.name ?? ''} ${row.scope ?? ''}`.toLowerCase()
    if (hay.includes(q)) out.push(row)
  }
  return out
}

/** Submits the Create Preset dialog cleanly. */
function submitPresetDialog(
  event: FormEvent<HTMLFormElement>,
  props: IConsolePresetsViewProps,
  setOpen: (open: boolean) => void
): void {
  event.preventDefault()
  const name = (props.presetName ?? '').trim()
  if (name === '' && (props.presetId ?? '').trim() === '') return
  if ((props.presetId ?? '').trim() === '' && name !== '') {
    props.onPresetIdChange?.(derivePresetSlug(name))
  }
  setOpen(false)
  props.onCreatePreset?.()
}

export default definePart({
  component: 'ConsolePresetsView',
  props: {
    locale: 'string',
    presets: 'array',
    status: 'string',
    presetId: 'string',
    presetName: 'string',
    presetStyle: 'string',
    presetBaseColor: 'string',
    presetRadius: 'string'
  },
  events: [
    'presetIdChange',
    'presetNameChange',
    'presetStyleChange',
    'presetBaseColorChange',
    'presetRadiusChange',
    'createPreset'
  ],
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
  /** Active UI locale. */
  const locale = props.locale === 'en' ? 'en' : 'zh'
  /** Search query text. */
  const [search, setSearch] = useState('')
  /** Create preset dialog open state. */
  const [createOpen, setCreateOpen] = useState(false)
  /** Advanced slug reveal toggle. */
  const [advancedOpen, setAdvancedOpen] = useState(false)
  /** Normalized preset rows. */
  const allRows = Array.isArray(props.presets) ? props.presets : []
  /** Filtered preset rows. */
  const rows = filterPresets(allRows, search)
  /** Loading state. */
  const loading = props.status === 'loading'
  /** Empty state owns the primary button when no presets exist. */
  const isEmpty = !loading && allRows.length === 0
  /** Preview slug shown in the Advanced disclosure. */
  const previewSlug =
    (props.presetId ?? '').trim() ||
    ((props.presetName ?? '').trim() !== ''
      ? derivePresetSlug(props.presetName ?? '')
      : 'custom-preset')

  /** Table columns for presets. */
  const columns: readonly ITianshuTableColumn<IPresetRow>[] = [
    {
      id: 'id',
      header: tConsole(locale, 'presets.colId'),
      mono: true,
      render: (row) => row.id ?? '—'
    },
    {
      id: 'name',
      header: tConsole(locale, 'presets.colName'),
      render: (row) => <b>{row.name ?? row.id ?? '—'}</b>
    },
    {
      id: 'version',
      header: tConsole(locale, 'presets.colVersion'),
      numeric: true,
      muted: true,
      render: (row) => row.version ?? '1.0.0'
    },
    {
      id: 'scope',
      header: tConsole(locale, 'presets.colScope'),
      render: (row) => (
        <span className="ts-tag">
          <span className="ts-dot ts-dot-ok" />
          {row.scope ?? 'tenant'}
        </span>
      )
    }
  ]

  return (
    <div {...(props.attrs as object)} style={props.style} data-testid="console-presets-view">
      <TianshuListPage
        head={
          <TianshuPageHead
            title={tConsole(locale, 'preset.title')}
            primaryAction={
              <button
                type="button"
                className={isEmpty || createOpen ? 'ts-btn' : 'ts-btn ts-btn-primary'}
                data-testid="presets-create-btn"
                onClick={() => {
                  setAdvancedOpen(false)
                  setCreateOpen(true)
                }}
              >
                {tConsole(locale, 'preset.createBtn')}
              </button>
            }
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
              primaryAction={
                <button
                  type="button"
                  className={createOpen ? 'ts-btn' : 'ts-btn ts-btn-primary'}
                  onClick={() => {
                    setAdvancedOpen(false)
                    setCreateOpen(true)
                  }}
                >
                  {tConsole(locale, 'preset.createBtn')}
                </button>
              }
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
            <button
              type="button"
              className="ts-btn ts-btn-ghost"
              onClick={() => setCreateOpen(false)}
            >
              {tConsole(locale, 'delivery.cancel')}
            </button>
            <button type="submit" form="create-preset-dialog-form" className="ts-btn ts-btn-primary">
              {tConsole(locale, 'preset.createBtn')}
            </button>
          </>
        }
      >
        <form
          id="create-preset-dialog-form"
          style={{ display: 'grid', gap: 'var(--s5)' }}
          onSubmit={(e) => submitPresetDialog(e, props, setCreateOpen)}
        >
          <TianshuFormField label={tConsole(locale, 'presets.nameLabel')}>
            <input
              type="text"
              className="ts-input"
              placeholder={tConsole(locale, 'presets.nameExample')}
              value={props.presetName ?? ''}
              onChange={(e) => {
                props.onPresetNameChange?.(e.target.value)
                props.onPresetIdChange?.(derivePresetSlug(e.target.value))
              }}
            />
          </TianshuFormField>

          <TianshuFormField label={tConsole(locale, 'presets.styleLabel')}>
            <input
              type="text"
              className="ts-input"
              placeholder="radix-nova"
              value={props.presetStyle ?? ''}
              onChange={(e) => props.onPresetStyleChange?.(e.target.value)}
            />
          </TianshuFormField>

          <TianshuFormField label={tConsole(locale, 'presets.baseColorLabel')}>
            <input
              type="text"
              className="ts-input"
              placeholder="zinc"
              value={props.presetBaseColor ?? ''}
              onChange={(e) => props.onPresetBaseColorChange?.(e.target.value)}
            />
          </TianshuFormField>

          <TianshuFormField label={tConsole(locale, 'presets.radiusLabel')}>
            <input
              type="text"
              className="ts-input"
              placeholder="0.5rem"
              value={props.presetRadius ?? ''}
              onChange={(e) => props.onPresetRadiusChange?.(e.target.value)}
            />
          </TianshuFormField>

          <button
            type="button"
            className="ts-disclosure-btn"
            onClick={() => setAdvancedOpen((open) => !open)}
          >
            <span>{tConsole(locale, 'dialog.advancedSlugPrefix')}</span>
            <span className="ts-mono">{previewSlug}</span>
            <span>· {tConsole(locale, 'dialog.advancedEdit')}</span>
          </button>

          {advancedOpen ? (
            <TianshuFormField label={tConsole(locale, 'presets.idLabel')}>
              <input
                type="text"
                className="ts-input ts-mono"
                placeholder="enterprise-admin"
                value={props.presetId ?? ''}
                onChange={(e) => props.onPresetIdChange?.(e.target.value)}
              />
            </TianshuFormField>
          ) : null}
        </form>
      </TianshuDialog>
    </div>
  )
}
