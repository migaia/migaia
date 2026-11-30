/** Opens the Governance asset preview drawer showing source code and extracted metadata JSON. */
import { buildDefineTemplate, defineEffect, extractDefineMetadata } from '@migaia/part-host'
import { writeField, type IMutableStore } from '../helpers/action-utils.ts'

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
  const extracted = extractDefineMetadata(sourceCode)
  const metaJson = extracted.valid
    ? JSON.stringify(
        {
          defineCall: extracted.defineCall,
          exports: extracted.exports,
          metadata: extracted.metadata
        },
        null,
        2
      )
    : extracted.error
  writeField(ctx.stores.ui, 'govActiveAssetKey', key)
  writeField(ctx.stores.ui, 'govActiveAssetName', ctx.detail?.name ?? rawId ?? key)
  writeField(
    ctx.stores.ui,
    'govActiveAssetMeta',
    `${rawKind} · ${ctx.stores.ui.get().assetScope ?? 'org'} · ${ctx.detail?.role ?? '1.0.0'}`
  )
  writeField(
    ctx.stores.ui,
    'govActiveAssetSpec',
    `// Source (${rawKind ?? 'unit'})
${sourceCode.trim()}

// Auto-extracted Metadata
${metaJson}`
  )
  writeField(ctx.stores.ui, 'govPreviewOpen', true)
}

export default defineEffect({ run: 'runGovOpenPreview', reads: ['ui', 'catalog'], writes: ['ui'] })
