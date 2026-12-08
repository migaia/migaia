/** Reactive view of the project asset page: listed assets, list states, and the delete dialog text. */
import { formatAssetRef } from '@migaia/part-contract'
import { defineDerive, normalizeUiLocale } from '@migaia/part-host'
import { formatBytes, formatRelativeTime } from '../helpers/format.ts'
import { CONSOLE_DEFAULT_LOCALE } from '../helpers/preferences.ts'
import { tConsole } from '../messages/console.ts'

/** One asset row of the table. */
export type IAssetRow = {
  readonly id: string
  readonly name: string
  readonly type: string
  readonly size: string
  readonly createdAt: string
  /** Reference string pages use to point at the asset (`asset:<hash>`). */
  readonly ref: string
}

/** Maps one listed asset record to its table row; records without a hash are skipped. */
function assetRow(record: Record<string, unknown>, locale: string): IAssetRow | undefined {
  if (typeof record.id !== 'string' || record.id === '') return undefined
  return {
    id: record.id,
    name: typeof record.name === 'string' ? record.name : record.id,
    type: typeof record.type === 'string' ? record.type : '',
    size: formatBytes(typeof record.size === 'number' ? record.size : undefined, locale),
    createdAt: formatRelativeTime(record.createdAt as string | undefined, locale).relative,
    ref: formatAssetRef(record.id)
  }
}

/** Computes the asset table rows, loading/empty flags, and the delete dialog's in-use notice. */
export function computeAssetsView(stores: {
  readonly session: Record<string, unknown>
  readonly ui: Record<string, unknown>
  readonly catalog: Record<string, unknown>
}) {
  /** UI locale. */
  const locale = normalizeUiLocale(stores.session.locale, CONSOLE_DEFAULT_LOCALE)
  /** Listed asset records. */
  const records = Array.isArray(stores.catalog.assets)
    ? (stores.catalog.assets as readonly Record<string, unknown>[])
    : []
  /** Table rows. */
  const rows: IAssetRow[] = []
  for (const record of records) {
    /** Row of this record. */
    const row = assetRow(record, locale)
    if (row !== undefined) rows.push(row)
  }
  /** True while the first list answer is pending. */
  const loading = stores.catalog.assetsStatus === 'loading' && rows.length === 0
  /** Draft files still using the asset the delete dialog is about. */
  const usages = Number(stores.ui.assetDeleteUsages ?? 0)
  return {
    rows,
    hasAssets: rows.length > 0,
    isEmpty: !loading && rows.length === 0,
    loading,
    deleteInUse: usages > 0,
    deleteNotInUse: usages <= 0,
    deleteMessage:
      usages > 0
        ? tConsole(locale, 'assets.deleteInUse').replace('{count}', String(usages))
        : tConsole(locale, 'assets.deleteConfirmDesc').replace(
            '{name}',
            String(stores.ui.assetDeleteName ?? '')
          )
  }
}

export default defineDerive({
  reads: ['session', 'ui', 'catalog'],
  compute: 'computeAssetsView'
})
