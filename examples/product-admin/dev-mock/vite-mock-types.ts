/** Record types of the back office API this project requests. */

/** One variation axis definition on a product or category. */
export type IMockVariationAxis = {
  readonly name: string
  readonly values: readonly string[]
}

/** One SKU row inside a product's variation matrix. */
export type IMockSku = {
  readonly skuCode: string
  readonly attrs: Readonly<Record<string, string>>
  readonly price: number
  readonly stock: number
  readonly volume: number
  readonly weight: number
  readonly size: string
  readonly listingTime: string
}

/** One e-commerce product record in the admin mock store. */
export type IMockProduct = {
  readonly id: string
  readonly sku: string
  readonly name: string
  readonly brand: string
  readonly categoryId: string
  readonly parentCategoryId: string
  readonly price: number
  readonly compareAtPrice?: number
  readonly cost: number
  readonly stock: number
  readonly status: 'active' | 'draft' | 'archived'
  readonly promotion: boolean
  readonly gift: boolean
  readonly banned: boolean
  readonly listingTime: string
  readonly promoTime: string | null
  readonly rating: number
  readonly sales30d: number
  readonly imageUrl: string
  readonly attributes: Readonly<Record<string, string>>
  readonly variations: readonly IMockVariationAxis[]
  readonly skuCount: number
  readonly skus: readonly IMockSku[]
}

/** One hierarchical category node with attributes, variations, and linked product ids. */
export type IMockCategory = {
  readonly id: string
  readonly name: string
  readonly parentId: string | null
  readonly attributes: readonly string[]
  readonly variations: readonly string[]
  readonly productIds: string[]
}

/** One shipping carrier option returned by `GET /carriers`. */
export type IMockCarrier = {
  readonly id: string
  readonly name: string
  readonly code: string
  readonly transitDays: number
  readonly baseRate: number
  readonly supportsColdChain: boolean
  readonly supportsHazmat: boolean
}

/** One fulfillment order returned by `GET /orders`. */
export type IMockOrder = {
  readonly id: string
  readonly orderNumber: string
  readonly customerName: string
  readonly customerEmail: string
  readonly warehouse: string
  readonly carrier: string
  readonly status: 'pending' | 'paid' | 'packed' | 'shipped' | 'delivered'
  readonly locked: boolean
  readonly total: number
  readonly itemCount: number
  readonly createdAt: string
  readonly updatedAt: string
}
