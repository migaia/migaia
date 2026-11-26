import { copyClipboard } from '@migaia/part-plugin-dom'
import { httpRequest } from '@migaia/part-runtime'
import { defineEffect } from '@migaia/part-host'
import type { IProjectEffectContext } from '../.generated/project-types.d.ts'
import { computeSkuCartesian } from '../derives/sku-cartesian.ts'
import type { IAdminUiState } from '../stores/admin-ui.ts'
import type { ISkuEditorState, ISkuRow } from '../stores/sku-editor.ts'

/** Action detail accepted by `sku-actions`. */
type ISkuActionDetail = {
  readonly op?: string
  readonly rowKey?: string | number
  readonly column?: string
  readonly value?: unknown
  readonly sku?: string
  readonly axis?: 'colors' | 'editions' | 'regions'
  readonly values?: Readonly<Record<string, unknown>>
  readonly fileName?: string
  readonly payloadBytes?: number
}

/**
 * Updates one cell of `skus` in a single O(n) pass preserving exact `===` identity on untouched
 * rows.
 */
function updateSkuRowCell(
  skus: readonly ISkuRow[],
  rowKey: string,
  column: string,
  value: unknown
): readonly ISkuRow[] {
  const next: ISkuRow[] = Array.from({ length: skus.length })
  for (let i = 0; i < skus.length; i += 1) {
    const row = skus[i]
    if (row.sku !== rowKey) {
      next[i] = row
    } else if (
      column === 'price' ||
      column === 'stock' ||
      column === 'weight' ||
      column === 'volume'
    ) {
      const num = Number(value)
      next[i] = { ...row, [column]: Number.isFinite(num) ? num : row[column] }
    } else {
      next[i] = { ...row, [column]: String(value ?? '') }
    }
  }
  return next
}

/** Updates one column across all SKU rows in a single O(n) pass. */
function bulkUpdateSkuColumn(
  skus: readonly ISkuRow[],
  column: 'price' | 'warehouse',
  value: number | string
): readonly ISkuRow[] {
  const next: ISkuRow[] = Array.from({ length: skus.length })
  for (let i = 0; i < skus.length; i += 1) {
    next[i] = { ...skus[i], [column]: value }
  }
  return next
}

/**
 * Handles SKU cell edits, variation additions, bulk price/warehouse set, 3D crash toggle, XHR image
 * upload, and clipboard copy.
 */
export async function runSkuAction(ctx: IProjectEffectContext<'sku-actions'>): Promise<unknown> {
  const detail = (
    ctx.detail && typeof ctx.detail === 'object' ? ctx.detail : {}
  ) as ISkuActionDetail
  const state = ctx.stores['sku-editor'].get() as ISkuEditorState
  const ui = ctx.stores['admin-ui'].get() as IAdminUiState
  const op =
    typeof detail.op === 'string'
      ? detail.op
      : detail.rowKey !== undefined && detail.column !== undefined
        ? 'editCell'
        : 'bulkApplyPrice'

  if (op === 'editCell' && detail.rowKey !== undefined && typeof detail.column === 'string') {
    const skus = updateSkuRowCell(state.skus, String(detail.rowKey), detail.column, detail.value)
    ctx.stores['sku-editor'].set({ ...state, skus, dirty: true, saveStatus: 'unsaved' })
    return { ok: true, rowKey: detail.rowKey, column: detail.column }
  }

  if (op === 'setBulkPrice') {
    const parsed = Number(detail.value ?? state.bulkPrice)
    if (Number.isFinite(parsed) && parsed > 0) {
      ctx.stores['sku-editor'].setField?.('bulkPrice', parsed)
    }
    return { ok: true }
  }

  if (op === 'bulkApplyPrice') {
    const skus = bulkUpdateSkuColumn(state.skus, 'price', state.bulkPrice)
    ctx.stores['sku-editor'].set({
      ...state,
      skus,
      dirty: true,
      saveStatus: `bulk-priced ($${state.bulkPrice})`
    })
    return { ok: true, count: skus.length }
  }

  if (op === 'bulkApplyWarehouse' && typeof detail.value === 'string' && detail.value.length > 0) {
    const skus = bulkUpdateSkuColumn(state.skus, 'warehouse', detail.value)
    ctx.stores['sku-editor'].set({
      ...state,
      skus,
      dirty: true,
      saveStatus: `warehouse:${detail.value}`
    })
    return { ok: true, count: skus.length }
  }

  if (op === 'addVariation' && detail.axis !== undefined && typeof detail.value === 'string') {
    const trimmed = detail.value.trim()
    if (trimmed.length === 0) return { ok: false }
    const existingAxis = state[detail.axis]
    if (existingAxis.includes(trimmed)) return { ok: true, skipped: true }
    const nextAxis = [...existingAxis, trimmed]
    const nextDraft: ISkuEditorState = { ...state, [detail.axis]: nextAxis }
    const nextSkus = computeSkuCartesian(
      {
        'sku-editor': {
          colors: nextDraft.colors,
          editions: nextDraft.editions,
          regions: nextDraft.regions,
          basePrice: nextDraft.basePrice
        }
      },
      state.skus,
      [`sku-editor.${detail.axis}`]
    )
    ctx.stores['sku-editor'].set({
      ...nextDraft,
      skus: nextSkus,
      dirty: true,
      saveStatus: 'unsaved'
    })
    return { ok: true, skuCount: nextSkus.length }
  }

  if (op === 'toggleConflict') {
    const nextVal = typeof detail.value === 'boolean' ? detail.value : !state.conflictFlag
    ctx.stores['sku-editor'].setField?.('conflictFlag', nextVal)
    return { ok: true, conflictFlag: nextVal }
  }

  if (op === 'copySku') {
    const skuCode =
      typeof detail.sku === 'string' ? detail.sku : String(detail.value ?? state.skus[0]?.sku ?? '')
    await copyClipboard(skuCode)
    ctx.stores['sku-editor'].setField?.('lastCopiedSku', skuCode)
    ctx.stores['admin-ui'].set({ ...ui, lastClipboard: skuCode })
    return { ok: true, sku: skuCode }
  }

  if (op === 'uploadImage') {
    const size =
      typeof detail.payloadBytes === 'number' && detail.payloadBytes > 0
        ? detail.payloadBytes
        : 65536
    const payload = new Uint8Array(size)
    payload.fill(72)
    ctx.stores['sku-editor'].set({ ...state, uploadProgress: 5 })
    const res = await httpRequest<{
      readonly ok: boolean
      readonly url: string
      readonly bytes: number
    }>(`/__api/admin/products/${encodeURIComponent(state.productId)}/image`, {
      method: 'POST',
      headers: { 'content-type': 'application/octet-stream' },
      body: new Blob([payload], { type: 'image/webp' }),
      onProgress: (ev) => {
        const up = ev.upload
        if (up !== undefined && up.total !== undefined && up.total > 0) {
          const pct = Math.min(100, Math.round((up.loaded / up.total) * 100))
          ctx.stores['sku-editor'].setField?.('uploadProgress', pct)
        }
      }
    })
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
    const vals = detail.values ?? {}
    const nextName =
      typeof vals.name === 'string' && vals.name.length > 0 ? vals.name : state.productName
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

  if (op === 'saveAll') {
    if (state.conflictFlag) {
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
      saveStatus: 'saved',
      caughtCode: 'none'
    })
    return { ok: true, count: state.skus.length }
  }

  return { ok: true, op }
}

/**
 * Product detail & SKU editor effect supporting cell edits, bulk updates, XHR upload, clipboard,
 * and SKU conflict raising.
 */
export default defineEffect({
  run: 'runSkuAction',
  input: 'sku-action-input',
  result: 'action-result',
  reads: ['sku-editor', 'admin-ui'],
  writes: ['sku-editor', 'admin-ui'],
  resources: ['products-api'],
  raises: ['SKU_CONFLICT']
})
