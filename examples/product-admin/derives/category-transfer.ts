import { defineDerive } from '@migaia/part-host'
import type { ICategoryProductOption } from '../stores/categories-view.ts'

/** Input slice read by `category-transfer`. */
type ICategoryTransferInputs = {
  readonly 'categories-view': {
    readonly availableProducts: readonly ICategoryProductOption[]
    readonly linkedProductIds: readonly string[]
  }
}

/** The two sides of the linked-products transfer list of the selected category. */
export type ICategoryTransfer = {
  /** Products not linked to the selected category, in pool order. */
  readonly available: readonly ICategoryProductOption[]
  /** Products linked to the selected category, in pool order. */
  readonly linked: readonly ICategoryProductOption[]
  /** True when every product is linked, so the available side shows its empty note. */
  readonly availableEmpty: boolean
  /** True when no product is linked, so the linked side shows its empty note. */
  readonly linkedEmpty: boolean
}

/** Splits the product pool into available and linked products in one O(n) pass. */
export function splitCategoryTransfer(inputs: ICategoryTransferInputs): ICategoryTransfer {
  /** Ids linked to the selected category. */
  const linkedIds = new Set(inputs['categories-view'].linkedProductIds)
  /** Products still available to link. */
  const available: ICategoryProductOption[] = []
  /** Products already linked. */
  const linked: ICategoryProductOption[] = []
  for (const product of inputs['categories-view'].availableProducts) {
    if (linkedIds.has(product.id)) linked.push(product)
    else available.push(product)
  }
  return {
    available,
    linked,
    availableEmpty: available.length === 0,
    linkedEmpty: linked.length === 0
  }
}

/** Available and linked products of the selected category for the transfer list. */
export default defineDerive({
  reads: ['categories-view.availableProducts', 'categories-view.linkedProductIds'],
  compute: 'splitCategoryTransfer'
})
