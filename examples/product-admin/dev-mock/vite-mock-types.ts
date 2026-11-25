/**
 * Domain types & catalog seed constants for the E-Commerce Admin mock API
 * (`framework/vite-mock-types.ts`, Wave 8).
 */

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

/** One shipping carrier option returned by `GET /__api/admin/carriers`. */
export type IMockCarrier = {
  readonly id: string
  readonly name: string
  readonly code: string
  readonly transitDays: number
  readonly baseRate: number
  readonly supportsColdChain: boolean
  readonly supportsHazmat: boolean
}

/** One fulfillment order returned by `GET /__api/admin/orders`. */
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

/** Complete mutable mock admin dataset held in memory by `AdminMockServer`. */
export type IMockAdminDataset = {
  readonly products: IMockProduct[]
  readonly productsById: Map<string, IMockProduct>
  readonly categories: IMockCategory[]
  readonly carriers: readonly IMockCarrier[]
  readonly orders: IMockOrder[]
  readonly ordersById: Map<string, IMockOrder>
  readonly warehouses: readonly string[]
  readonly revenueTrend: readonly {
    readonly date: string
    readonly revenue: number
    readonly orders: number
    readonly conversionRate: number
  }[]
  readonly categoryShare: readonly {
    readonly category: string
    readonly revenue: number
    readonly share: number
    readonly units: number
  }[]
  readonly priceHistory: readonly {
    readonly time: string
    readonly open: number
    readonly high: number
    readonly low: number
    readonly close: number
    readonly volume: number
  }[]
  readonly warehouseHeatmap: readonly {
    readonly warehouse: string
    readonly week: string
    readonly utilization: number
    readonly units: number
  }[]
  liveTickSeq: number
}

/** Flagship 10-color axis for `prod-1001` (10x10x10 = 1,000 SKUs). */
export const FLAGSHIP_COLORS = [
  'Obsidian Black',
  'Arctic Silver',
  'Midnight Navy',
  'Sage Green',
  'Sandstone',
  'Burgundy',
  'Slate Blue',
  'Copper Rose',
  'Graphite',
  'Ivory'
] as const

/** Flagship 10-edition axis for `prod-1001`. */
export const FLAGSHIP_EDITIONS = [
  'Standard 64GB',
  'Studio 128GB',
  'Pro 256GB',
  'Master 512GB',
  'Touring 1TB',
  'USB-C Lossless',
  'Balanced 4.4mm',
  'Broadcast Mic',
  'Spatial Atmos',
  'Reference DAC'
] as const

/** Flagship 10-bundle axis for `prod-1001`. */
export const FLAGSHIP_BUNDLES = [
  'US Retail',
  'EU Retail',
  'JP Retail',
  'UK Retail',
  'APAC Retail',
  'Travel Case Kit',
  'Studio Stand Kit',
  'Dual Battery Kit',
  'Balanced Cable Kit',
  'Creator Complete'
] as const

/** Realistic brands cycled deterministically across the 2,000-product catalog. */
export const CATALOG_BRANDS = [
  'Aurora',
  'Kestrel',
  'Nordic',
  'Veloce',
  'Helios',
  'Solstice',
  'Meridian',
  'Cinder',
  'Stratos',
  'Vanguard'
] as const

/** Realistic product templates tied to leaf categories (fixed compile-time array). */
export const CATALOG_TEMPLATES = [
  {
    cat: 'audio',
    parent: 'electronics',
    noun: 'Studio ANC Headphones',
    basePrice: 349,
    weight: 285,
    dims: '192x168x82'
  },
  {
    cat: 'audio',
    parent: 'electronics',
    noun: 'Planar Open-Back Monitors',
    basePrice: 529,
    weight: 340,
    dims: '210x185x95'
  },
  {
    cat: 'laptops',
    parent: 'electronics',
    noun: 'Ultrabook 14 Pro',
    basePrice: 1499,
    weight: 1320,
    dims: '312x221x15'
  },
  {
    cat: 'laptops',
    parent: 'electronics',
    noun: 'Creator Workstation 16',
    basePrice: 2199,
    weight: 1860,
    dims: '355x248x18'
  },
  {
    cat: 'phones',
    parent: 'electronics',
    noun: 'Titanium 5G Smartphone',
    basePrice: 999,
    weight: 194,
    dims: '158x76x8'
  },
  {
    cat: 'outerwear',
    parent: 'apparel',
    noun: 'Alpine Shell Jacket',
    basePrice: 289,
    weight: 460,
    dims: '340x260x45'
  },
  {
    cat: 'footwear',
    parent: 'apparel',
    noun: 'Carbon Trail Runners',
    basePrice: 179,
    weight: 540,
    dims: '320x210x120'
  },
  {
    cat: 'lighting',
    parent: 'home',
    noun: 'Architectural Desk Lamp',
    basePrice: 145,
    weight: 1420,
    dims: '440x160x160'
  },
  {
    cat: 'furniture',
    parent: 'home',
    noun: 'Modular Walnut Standing Desk',
    basePrice: 789,
    weight: 28500,
    dims: '1400x700x740'
  },
  {
    cat: 'bags',
    parent: 'accessories',
    noun: 'Ballistic Commuter Pack 24L',
    basePrice: 215,
    weight: 1120,
    dims: '480x310x180'
  },
  {
    cat: 'wearables',
    parent: 'accessories',
    noun: 'Sapphire GPS Chrono Watch',
    basePrice: 429,
    weight: 68,
    dims: '46x46x12'
  }
] as const

/** Realistic series descriptors avoiding placeholder words. */
export const SERIES_TAGS = [
  'MK-II',
  'Air',
  'Core',
  'Studio',
  'Apex',
  'Edge',
  'Pulse',
  'Craft',
  'Prime',
  'Lite'
] as const

/** Five fulfillment warehouses used across orders and the 8-week heatmap. */
export const WAREHOUSES = ['Shenzhen', 'Shanghai', 'Frankfurt', 'Dallas', 'Tokyo'] as const

/** Realistic customer names for seeded fulfillment orders. */
export const MOCK_CUSTOMERS = [
  ['Hannah Lindqvist', 'hannah.lindqvist@nordicmail.se'],
  ['Kenji Takahashi', 'k.takahashi@kanto-ops.jp'],
  ['Elena Rostova', 'elena.rostova@atelier-eu.de'],
  ['Marcus Vance', 'mvance@pacificsupply.us'],
  ['Priya Nair', 'priya.nair@meridianlabs.sg'],
  ['Mateo Silva', 'mateo.silva@andes-retail.cl']
] as const
