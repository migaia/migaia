import { defineEffect } from '@migaia/part-host'
import type { IProjectEffectContext } from '../.generated/project-types.d.ts'
import type { ISkuEditorState } from '../stores/sku-editor.ts'

/** Optional save action detail allowing explicit conflict override during testing. */
type IProductSaveDetail = {
  readonly skuConflict?: boolean
}

/**
 * Route `action` & transactional save handler for `product-detail.json`. Raises `SKU_CONFLICT` when
 * `sku-editor.conflictFlag` is armed so transactions roll back cleanly and `catch: [{ code:
 * 'SKU_CONFLICT' }]` handles the conflict in the event chain.
 */
export async function runProductSaveAction(
  ctx: IProjectEffectContext<'product-save-action'>
): Promise<{ readonly ok: true; readonly skuCount: number }> {
  const detail = (
    ctx.detail && typeof ctx.detail === 'object' ? ctx.detail : {}
  ) as IProductSaveDetail
  const state = ctx.stores['sku-editor'].get() as ISkuEditorState

  if (state.conflictFlag || detail.skuConflict === true) {
    ctx.raise('SKU_CONFLICT', { params: { productId: state.productId } })
  }

  await ctx.resources['products-api'].save({
    id: state.productId,
    name: state.productName,
    price: state.basePrice,
    skus: state.skus.map((r) => ({
      skuCode: r.sku,
      attrs: { Color: r.color, Edition: r.edition, Region: r.region },
      price: r.price,
      stock: r.stock,
      volume: r.volume,
      weight: r.weight,
      size: '192x168x82 mm',
      listingTime: r.listingDate
    }))
  })
  ctx.stores['sku-editor'].set({
    ...state,
    dirty: false,
    saveStatus: `saved (${state.skus.length} SKUs)`,
    caughtCode: 'none'
  })
  return { ok: true, skuCount: state.skus.length }
}

/** Transactional product & SKU save route action raising `SKU_CONFLICT` on duplicate/conflict state. */
export default defineEffect({
  run: 'runProductSaveAction',
  input: 'product-save-input',
  result: 'action-result',
  reads: ['sku-editor'],
  writes: ['sku-editor'],
  resources: ['products-api'],
  raises: ['SKU_CONFLICT']
})
