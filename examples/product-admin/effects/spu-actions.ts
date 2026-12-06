import { httpRequest } from '@migaia/part-runtime'
import { defineEffect } from '@migaia/part-host'
import type { IProjectEffectContext } from '../.generated/project-types.d.ts'
import type { ISkuEditorState } from '../stores/sku-editor.ts'
import { ADMIN_API } from '../helpers/admin-api.ts'

/** Action detail accepted by `spu-actions`. */
type ISpuActionDetail = {
  readonly op?: string
  readonly values?: Readonly<Record<string, unknown>>
  readonly payloadBytes?: number
}

/**
 * Handles the product details form: uploads the hero image with progress (`uploadImage`) and saves
 * the product fields (`saveSpu`).
 */
export async function runSpuAction(ctx: IProjectEffectContext<'spu-actions'>): Promise<unknown> {
  /** Action detail, or an empty object when the press carried none. */
  const detail = (
    ctx.detail && typeof ctx.detail === 'object' ? ctx.detail : {}
  ) as ISpuActionDetail
  /** Product editor state before this action. */
  const state = ctx.stores['sku-editor'].get() as ISkuEditorState
  /** Requested operation; a bare press saves the product fields. */
  const op = typeof detail.op === 'string' ? detail.op : 'saveSpu'

  if (op === 'uploadImage') {
    /** Upload size in bytes; 64 KiB when the detail gives none. */
    const size =
      typeof detail.payloadBytes === 'number' && detail.payloadBytes > 0
        ? detail.payloadBytes
        : 65536
    /** Placeholder image bytes sent as the upload body. */
    const payload = new Uint8Array(size)
    payload.fill(72)
    ctx.stores['sku-editor'].set({ ...state, uploadProgress: 5 })
    /** Server reply with the stored image address. */
    const res = await httpRequest<{
      readonly ok: boolean
      readonly url: string
      readonly bytes: number
    }>(`${ADMIN_API}/products/${encodeURIComponent(state.productId)}/image`, {
      method: 'POST',
      headers: { 'content-type': 'application/octet-stream' },
      body: new Blob([payload], { type: 'image/webp' }),
      onProgress: (ev) => {
        /** Upload progress of this event, when the browser reports it. */
        const up = ev.upload
        if (up !== undefined && up.total !== undefined && up.total > 0) {
          /** Uploaded share as a whole percentage, capped at 100. */
          const pct = Math.min(100, Math.round((up.loaded / up.total) * 100))
          ctx.stores['sku-editor'].setField?.('uploadProgress', pct)
        }
      }
    })
    /** Editor state after the upload, which progress events have changed. */
    const latest = ctx.stores['sku-editor'].get() as ISkuEditorState
    ctx.stores['sku-editor'].set({
      ...latest,
      uploadProgress: 100,
      uploadedUrl: res.data.url,
      dirty: true,
      saveStatus: 'image-uploaded'
    })
    return res.data
  }

  if (op === 'saveSpu') {
    /** Submitted form values. */
    const vals = detail.values ?? {}
    /** Submitted name, else the current product name. */
    const nextName =
      typeof vals.name === 'string' && vals.name.length > 0 ? vals.name : state.productName
    /** Submitted positive price, else the current base price. */
    const nextPrice =
      typeof vals.price === 'number' && vals.price > 0 ? vals.price : state.basePrice
    ctx.stores['sku-editor'].set({
      ...state,
      productName: nextName,
      basePrice: nextPrice,
      dirty: false,
      saveStatus: 'saved'
    })
    await ctx.resources['products-api'].save({
      id: state.productId,
      name: nextName,
      price: nextPrice,
      brand: typeof vals.brand === 'string' ? vals.brand : undefined,
      sku: typeof vals.sku === 'string' ? vals.sku : undefined,
      categoryId: typeof vals.categoryId === 'string' ? vals.categoryId : undefined,
      stock: typeof vals.stock === 'number' ? vals.stock : undefined,
      status: typeof vals.status === 'string' ? vals.status : undefined
    })
    return { ok: true, saved: true }
  }

  return { ok: true, op }
}

/** Product details form effect: hero image upload and product field save. */
export default defineEffect({
  run: 'runSpuAction',
  input: 'sku-action-input',
  result: 'action-result',
  reads: ['sku-editor'],
  writes: ['sku-editor'],
  resources: ['products-api']
})
