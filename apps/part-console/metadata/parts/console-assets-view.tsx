/**
 * Normative Project Assets list page (`console-assets-view`) built on `TianshuListPage`,
 * `TianshuDataTable`, `TianshuPageHead`, `TianshuEmptyState`, and `TianshuDialog`.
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
import { formatBytes } from '../helpers/format.ts'
import { ConsoleProjectTabs } from '../helpers/project-tabs.tsx'
import { tConsole } from '../messages/console.ts'

/** One project asset row displayed in the assets table. */
type IAssetRow = {
  readonly name?: string
  readonly hash?: string
  readonly size?: number
}

/** Props accepted by `ConsoleAssetsView`. */
type IConsoleAssetsViewProps = {
  readonly tenant?: string
  readonly workspace?: string
  readonly project?: string
  readonly locale?: string
  readonly assets?: readonly IAssetRow[]
  readonly status?: string
  readonly onUploadAsset?: (detail: { readonly name: string }) => void
} & IRootProps

/** Filters asset rows by filename or hash in O(n). */
function filterAssets(rows: readonly IAssetRow[], query: string): readonly IAssetRow[] {
  const q = query.trim().toLowerCase()
  if (q === '') return rows
  const out: IAssetRow[] = []
  for (const row of rows) {
    const hay = `${row.name ?? ''} ${row.hash ?? ''}`.toLowerCase()
    if (hay.includes(q)) out.push(row)
  }
  return out
}

/** Submits the Upload Asset dialog cleanly. */
function submitAssetDialog(
  event: FormEvent<HTMLFormElement>,
  name: string,
  setName: (next: string) => void,
  setUploadOpen: (open: boolean) => void,
  onUploadAsset?: (detail: { readonly name: string }) => void
): void {
  event.preventDefault()
  const trimmed = name.trim()
  if (trimmed === '') return
  onUploadAsset?.({ name: trimmed })
  setName('')
  setUploadOpen(false)
}

/** Copies the `{ "$asset": "<hash>" }` binding snippet to the clipboard when available. */
function copyAssetBinding(hash: string, setCopiedHash: (hash: string) => void): void {
  const snippet = JSON.stringify({ $asset: hash })
  if (typeof globalThis.navigator === 'object' && globalThis.navigator.clipboard !== undefined) {
    void globalThis.navigator.clipboard.writeText(snippet).catch(() => undefined)
  }
  setCopiedHash(hash)
}

export default definePart({
  component: 'ConsoleAssetsView',
  props: {
    tenant: 'string',
    workspace: 'string',
    project: 'string',
    locale: 'string',
    assets: 'array',
    status: 'string'
  },
  events: ['uploadAsset'],
  eventPayloads: {
    uploadAsset: {
      type: 'shape',
      fields: { name: 'string', size: 'number' }
    }
  }
})

/** Normative project assets list page with Upload Asset dialog. */
export function ConsoleAssetsView(props: IConsoleAssetsViewProps) {
  /** Active UI locale. */
  const locale = props.locale === 'en' ? 'en' : 'zh'
  /** Search query text. */
  const [search, setSearch] = useState('')
  /** Upload-asset dialog open state. */
  const [uploadOpen, setUploadOpen] = useState(false)
  /** Filename draft for uploading a new asset. */
  const [fileName, setFileName] = useState('')
  /** Last copied asset hash for inline feedback. */
  const [copiedHash, setCopiedHash] = useState('')
  /** Normalized asset rows. */
  const allRows = Array.isArray(props.assets) ? props.assets : []
  /** Filtered asset rows. */
  const rows = filterAssets(allRows, search)
  /** Whether the resource is currently loading. */
  const loading = props.status === 'loading'
  /** Whether there are no uploaded assets yet. */
  const isEmpty = !loading && allRows.length === 0

  /** Table columns for uploaded project assets. */
  const columns: readonly ITianshuTableColumn<IAssetRow>[] = [
    {
      id: 'name',
      header: tConsole(locale, 'assets.colName'),
      render: (row) => <b>{row.name ?? row.hash ?? '—'}</b>
    },
    {
      id: 'hash',
      header: tConsole(locale, 'assets.colHash'),
      mono: true,
      render: (row) => row.hash ?? '—'
    },
    {
      id: 'size',
      header: tConsole(locale, 'assets.colSize'),
      numeric: true,
      muted: true,
      render: (row) => formatBytes(row.size, locale)
    },
    {
      id: 'actions',
      header: '',
      align: 'right',
      render: (row) => {
        const hash = row.hash ?? row.name ?? 'asset'
        return (
          <button
            type="button"
            className="ts-btn ts-btn-sm ts-btn-ghost"
            onClick={() => copyAssetBinding(hash, setCopiedHash)}
          >
            {copiedHash === hash
              ? tConsole(locale, 'assets.copied')
              : tConsole(locale, 'assets.useBtn')}
          </button>
        )
      }
    }
  ]

  return (
    <div {...(props.attrs as object)} style={props.style} data-testid="console-assets-view">
      <TianshuListPage
        head={
          <TianshuPageHead
            title={props.project || tConsole(locale, 'assets.title')}
            subtitle={
              props.workspace && props.project ? (
                <span className="ts-mono">
                  {props.workspace}/{props.project}
                </span>
              ) : (
                tConsole(locale, 'assets.title')
              )
            }
            primaryAction={
              <button
                type="button"
                className={isEmpty || uploadOpen ? 'ts-btn' : 'ts-btn ts-btn-primary'}
                data-testid="assets-upload-btn"
                onClick={() => setUploadOpen(true)}
              >
                {tConsole(locale, 'assets.uploadBtn')}
              </button>
            }
          />
        }
        tabs={
          <ConsoleProjectTabs
            tenant={props.tenant ?? ''}
            workspace={props.workspace ?? ''}
            project={props.project ?? ''}
            locale={locale}
            activeTab="assets"
          />
        }
        searchValue={search}
        searchPlaceholder={tConsole(locale, 'assets.searchPlaceholder')}
        searchAriaLabel={tConsole(locale, 'assets.searchPlaceholder')}
        onSearchChange={setSearch}
        countLabel={tConsole(locale, 'list.countTotal').replace('{n}', String(rows.length))}
      >
        <TianshuDataTable
          columns={columns}
          rows={rows}
          rowKey={(row) => row.hash ?? row.name ?? 'asset'}
          loading={loading}
          loadingAriaLabel={tConsole(locale, 'list.loading')}
          empty={
            <TianshuEmptyState
              title={tConsole(locale, 'assets.title')}
              description={tConsole(locale, 'assets.empty')}
              primaryAction={
                <button
                  type="button"
                  className={uploadOpen ? 'ts-btn' : 'ts-btn ts-btn-primary'}
                  onClick={() => setUploadOpen(true)}
                >
                  {tConsole(locale, 'assets.uploadBtn')}
                </button>
              }
            />
          }
        />
      </TianshuListPage>

      <TianshuDialog
        open={uploadOpen}
        title={tConsole(locale, 'assets.uploadDialogTitle')}
        description={tConsole(locale, 'assets.uploadDialogDesc')}
        onClose={() => setUploadOpen(false)}
        footer={
          <>
            <button
              type="button"
              className="ts-btn ts-btn-ghost"
              onClick={() => setUploadOpen(false)}
            >
              {tConsole(locale, 'delivery.cancel')}
            </button>
            <button type="submit" form="upload-asset-dialog-form" className="ts-btn ts-btn-primary">
              {tConsole(locale, 'assets.uploadBtn')}
            </button>
          </>
        }
      >
        <form
          id="upload-asset-dialog-form"
          style={{ display: 'grid', gap: 'var(--s5)' }}
          onSubmit={(e) =>
            submitAssetDialog(e, fileName, setFileName, setUploadOpen, props.onUploadAsset)
          }
        >
          <TianshuFormField label={tConsole(locale, 'assets.fileNameLabel')}>
            <input
              type="text"
              className="ts-input"
              placeholder={tConsole(locale, 'assets.fileNameExample')}
              value={fileName}
              onChange={(e) => setFileName(e.target.value)}
            />
          </TianshuFormField>
        </form>
      </TianshuDialog>
    </div>
  )
}
