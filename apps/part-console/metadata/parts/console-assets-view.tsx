/**
 * Project assets panel (`console-assets-view`): uploads project assets, lists files with `Intl`
 * byte sizes and monospace content hashes, and copies `{ "$asset": "<hash>" }` bindings.
 */
import { useState, type FormEvent } from 'react'
import { definePart, type IRootProps } from '@migaia/part-host'
import { formatBytes } from '../helpers/format.ts'
import { tConsole } from '../messages/console.ts'

/** One project asset row displayed in the assets table. */
type IAssetRow = {
  readonly name?: string
  readonly hash?: string
  readonly size?: number
}

/** Props accepted by `ConsoleAssetsView`. */
type IConsoleAssetsViewProps = {
  readonly locale?: string
  readonly assets?: readonly IAssetRow[]
  readonly onUploadAsset?: (detail: { readonly name: string }) => void
} & IRootProps

/** Handles asset upload form submit without full reload. */
function submitAssetForm(
  event: FormEvent<HTMLFormElement>,
  name: string,
  setName: (next: string) => void,
  onUploadAsset?: (detail: { readonly name: string }) => void
): void {
  event.preventDefault()
  /** Trimmed filename. */
  const trimmed = name.trim()
  if (trimmed === '') return
  onUploadAsset?.({ name: trimmed })
  setName('')
}

/** Copies the `{ "$asset": "<hash>" }` binding snippet to the clipboard when available. */
function copyAssetBinding(hash: string, setCopiedHash: (hash: string) => void): void {
  /** Metadata asset reference expression. */
  const snippet = JSON.stringify({ $asset: hash })
  if (typeof globalThis.navigator === 'object' && globalThis.navigator.clipboard !== undefined) {
    void globalThis.navigator.clipboard.writeText(snippet).catch(() => undefined)
  }
  setCopiedHash(hash)
}

export default definePart({
  component: 'ConsoleAssetsView',
  props: {
    locale: 'string',
    assets: 'array'
  },
  events: ['uploadAsset'],
  eventPayloads: {
    uploadAsset: {
      type: 'shape',
      fields: { name: 'string', size: 'number' }
    }
  }
})

/** Project assets upload, list, and reference-copy screen. */
export function ConsoleAssetsView(props: IConsoleAssetsViewProps) {
  /** Active UI locale. */
  const locale = props.locale === 'en' ? 'en' : 'zh'
  /** Filename draft for uploading a new asset. */
  const [fileName, setFileName] = useState('')
  /** Last copied asset hash for inline feedback. */
  const [copiedHash, setCopiedHash] = useState('')
  /** Normalized asset rows. */
  const rows = Array.isArray(props.assets) ? props.assets : []

  return (
    <section
      {...(props.attrs as object)}
      style={props.style}
      className="ts-card"
      data-testid="console-assets-view"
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
          {tConsole(locale, 'assets.title')}
        </h2>
        <form
          style={{ display: 'flex', gap: '8px', alignItems: 'center' }}
          onSubmit={(e) => submitAssetForm(e, fileName, setFileName, props.onUploadAsset)}
        >
          <input
            type="text"
            value={fileName}
            placeholder={tConsole(locale, 'assets.namePlaceholder')}
            style={{ width: '220px' }}
            onChange={(e) => setFileName(e.target.value)}
          />
          <button type="submit" className="ts-btn-primary" data-variant="default">
            {tConsole(locale, 'assets.uploadBtn')}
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
          {tConsole(locale, 'assets.empty')}
        </div>
      ) : (
        <table>
          <thead>
            <tr>
              <th>{tConsole(locale, 'assets.colName')}</th>
              <th>{tConsole(locale, 'assets.colHash')}</th>
              <th>{tConsole(locale, 'assets.colSize')}</th>
              <th>{tConsole(locale, 'assets.colRef')}</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((row, idx) => {
              const hash = row.hash ?? `asset-${idx}`
              return (
                <tr key={hash}>
                  <td>{row.name ?? hash}</td>
                  <td className="t-mono">{hash}</td>
                  <td className="t-tabular">{formatBytes(row.size, locale)}</td>
                  <td>
                    <button type="button" onClick={() => copyAssetBinding(hash, setCopiedHash)}>
                      {copiedHash === hash
                        ? tConsole(locale, 'assets.copied')
                        : tConsole(locale, 'assets.useBtn')}
                    </button>
                  </td>
                </tr>
              )
            })}
          </tbody>
        </table>
      )}
    </section>
  )
}
