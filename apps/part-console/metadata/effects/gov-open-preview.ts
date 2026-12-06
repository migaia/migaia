/** Opens the Governance asset preview dialog showing stored source and the asset's metadata. */
import { defineEffect } from '@migaia/part-host'
import { type IMutableStore } from '../helpers/action-utils.ts'

type IGovItem = {
  readonly id: string
  readonly kind: string
  readonly source?: string
  readonly spec?: string
}
type ICtx = {
  /**
   * The list row: `value` is its `kind:id` key, `meta` the row's localized kind, scope and version
   * line, `scope` the scope that defines it and `version` its version text.
   */
  readonly detail?: {
    readonly value?: string
    readonly name?: string
    readonly meta?: string
    readonly scope?: string
    readonly version?: string
  }
  readonly stores: { readonly ui: IMutableStore; readonly catalog: IMutableStore }
  readonly resources?: Readonly<Record<string, unknown>>
  readonly raise?: (code: string, params?: Readonly<Record<string, unknown>>) => never
  readonly signal?: AbortSignal
}

/**
 * Opens the preview of the clicked row. The dialog repeats the row's own kind, scope and version,
 * then shows the asset's stored source, if any, followed by its metadata. An asset with no stored
 * source shows its metadata only: nothing is generated in place of source.
 */
export async function runGovOpenPreview(ctx: ICtx): Promise<void> {
  /** Row key, `kind:id`. */
  const key = ctx.detail?.value
  if (!key) return
  /** Governance entries the catalog loaded. */
  const list = (
    Array.isArray(ctx.stores.catalog.get().governance) ? ctx.stores.catalog.get().governance : []
  ) as readonly IGovItem[]
  /** Kind and id parsed from the key. */
  const [kind = '', id = ''] = key.split(':')
  /** Catalog entry of the row, holding its source when stored. */
  const found = list.find((item) => item.kind === kind && item.id === id)
  /** Stored source text, or empty. */
  const source = (found?.source ?? found?.spec ?? '').trim()
  /** Metadata of the asset as the row states it. */
  const metadata: Record<string, string> = { id, kind }
  if (ctx.detail?.scope) metadata.scope = ctx.detail.scope
  if (ctx.detail?.version && ctx.detail.version !== '—') metadata.version = ctx.detail.version
  /** Metadata as indented JSON. */
  const metaJson = JSON.stringify(metadata, null, 2)
  ctx.stores.ui.setField('govActiveAssetKey', key)
  ctx.stores.ui.setField('govActiveAssetName', ctx.detail?.name ?? id)
  ctx.stores.ui.setField('govActiveAssetMeta', ctx.detail?.meta ?? '')
  ctx.stores.ui.setField(
    'govActiveAssetSpec',
    source === '' ? metaJson : `${source}\n\n${metaJson}`
  )
  ctx.stores.ui.setField('govPreviewOpen', true)
}

export default defineEffect({ run: 'runGovOpenPreview', reads: ['catalog'], writes: ['ui'] })
