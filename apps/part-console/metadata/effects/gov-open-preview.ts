/** Opens the Governance asset preview drawer showing source code and structured metadata. */
import { buildDefineTemplate, defineEffect } from '@migaia/part-host'
import { type IMutableStore } from '../helpers/action-utils.ts'

type IGovItem = {
  readonly id: string
  readonly kind: string
  readonly source?: string
  readonly spec?: string
}
type ICtx = {
  readonly detail?: { readonly value?: string; readonly name?: string; readonly role?: string }
  readonly stores: { readonly ui: IMutableStore; readonly catalog: IMutableStore }
  readonly resources?: Readonly<Record<string, unknown>>
  readonly raise?: (code: string, params?: Readonly<Record<string, unknown>>) => never
  readonly signal?: AbortSignal
}

/** Builds source + extracted metadata preview and opens the preview modal. */
export async function runGovOpenPreview(ctx: ICtx): Promise<void> {
  const key = ctx.detail?.value
  if (!key) return
  const list = (
    Array.isArray(ctx.stores.catalog.get().governance) ? ctx.stores.catalog.get().governance : []
  ) as readonly IGovItem[]
  const found = list.find((item) => `${item.kind}:${item.id}` === key)
  const [rawKind, rawId] = key.split(':')
  const sourceCode =
    found?.source ?? found?.spec ?? buildDefineTemplate(rawKind ?? 'theme', rawId ?? 'custom')
  const metaJson = JSON.stringify(
    { id: rawId ?? key, kind: rawKind ?? 'unit', scope: ctx.stores.ui.get().assetScope ?? 'org' },
    null,
    2
  )
  ctx.stores.ui.setField( 'govActiveAssetKey', key)
  ctx.stores.ui.setField( 'govActiveAssetName', ctx.detail?.name ?? rawId ?? key)
  ctx.stores.ui.setField(
    'govActiveAssetMeta',
    `${rawKind} · ${ctx.stores.ui.get().assetScope ?? 'org'} · ${ctx.detail?.role ?? '1.0.0'}`
  )
  ctx.stores.ui.setField(
    'govActiveAssetSpec',
    `// Source (${rawKind ?? 'unit'})
${sourceCode.trim()}

// Auto-extracted Metadata
${metaJson}`
  )
  ctx.stores.ui.setField( 'govPreviewOpen', true)
}

export default defineEffect({ run: 'runGovOpenPreview', reads: ['ui', 'catalog'], writes: ['ui'] })
