import { defineDerive } from '@migaia/part-host'
import type { ISkuRow } from '../stores/sku-editor.ts'

/** Input slice read by `sku-linked-fields`. */
type ISkuLinkedInputs = {
  readonly 'sku-editor': {
    readonly skus: readonly ISkuRow[]
    readonly bulkPrice: number
  }
}

/** Linked form-control visibility, enablement, and summary readout derived from active SKUs. */
export type ISkuLinkedFieldsResult = {
  readonly showBulkWarehouse: boolean
  readonly bulkDisabled: boolean
  readonly summaryText: string
  readonly skuCount: number
  readonly totalStock: number
}

/** Computes linked form-control flags and aggregate SKU counts in a single O(n) pass. */
export function computeSkuLinkedFields(inputs: ISkuLinkedInputs): ISkuLinkedFieldsResult {
  const skus = inputs['sku-editor'].skus
  const bulkPrice = inputs['sku-editor'].bulkPrice
  /** Total active SKU row count. */
  const skuCount = skus.length
  /** Summed inventory units across all SKUs. */
  let totalStock = 0
  /** Lowest unit price seen across all SKUs. */
  let minPrice = Number.POSITIVE_INFINITY
  /** Highest unit price seen across all SKUs. */
  let maxPrice = 0

  for (const row of skus) {
    totalStock += row.stock
    if (row.price < minPrice) minPrice = row.price
    if (row.price > maxPrice) maxPrice = row.price
  }

  const showBulkWarehouse = skuCount >= 4
  const bulkDisabled = skuCount === 0 || !Number.isFinite(bulkPrice) || bulkPrice <= 0
  const rangeText = skuCount > 0 ? `$${minPrice}–$${maxPrice}` : '$0'

  return {
    showBulkWarehouse,
    bulkDisabled,
    skuCount,
    totalStock,
    summaryText: `${skuCount} SKUs · ${totalStock} units · ${rangeText}`
  }
}

/** Linked form fields derive driving bulk action enablement and live SKU summary text. */
export default defineDerive({
  reads: ['sku-editor.skus', 'sku-editor.bulkPrice'],
  compute: 'computeSkuLinkedFields'
})
