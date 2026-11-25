import { defineStore } from '@migaia/part-host'

/** One editable SKU matrix row displayed in the virtualized SKU table. */
export type ISkuRow = {
  readonly sku: string
  readonly color: string
  readonly edition: string
  readonly region: string
  readonly price: number
  readonly stock: number
  readonly warehouse: string
  readonly listingDate: string
  readonly weight: number
  readonly volume: number
}

/** Product detail, variation axes, SKU matrix, 3D crash toggle, and image upload state. */
export type ISkuEditorState = {
  readonly productId: string
  readonly productName: string
  readonly basePrice: number
  readonly colors: readonly string[]
  readonly editions: readonly string[]
  readonly regions: readonly string[]
  readonly skus: readonly ISkuRow[]
  readonly bulkPrice: number
  readonly dirty: boolean
  readonly saveStatus: string
  /**
   * 3D asset shown in the product preview (`icosahedron`, `torus`, or the unsupported legacy
   * `obj-scan`).
   */
  readonly previewAsset: string
  readonly uploadProgress: number
  readonly uploadedUrl: string
  readonly lastCopiedSku: string
  readonly conflictFlag: boolean
  readonly caughtCode: string
}

/** Default color variation axis values for flagship `prod-1001`. */
const DEFAULT_COLORS: readonly string[] = ['Obsidian Black', 'Arctic Silver', 'Midnight Navy']
/** Default edition variation axis values for flagship `prod-1001`. */
const DEFAULT_EDITIONS: readonly string[] = ['Standard 64GB', 'Studio 128GB']
/** Default region/bundle variation axis values for flagship `prod-1001`. */
const DEFAULT_REGIONS: readonly string[] = ['US Retail', 'EU Retail']
/** Default fulfillment warehouses assigned across initial SKUs (compile-time fixed 5-element tuple). */
const DEFAULT_WAREHOUSES = ['Shenzhen', 'Shanghai', 'Frankfurt', 'Dallas', 'Tokyo'] as const

/** Builds the deterministic initial SKU rows for `prod-1001`. */
function buildInitialSkus(): readonly ISkuRow[] {
  /** Seeded SKU list matching `DEFAULT_COLORS x DEFAULT_EDITIONS x DEFAULT_REGIONS`. */
  const rows: ISkuRow[] = []
  /** Monotonic 1-based sequence counter. */
  let seq = 1
  for (let c = 0; c < DEFAULT_COLORS.length; c += 1) {
    for (let e = 0; e < DEFAULT_EDITIONS.length; e += 1) {
      for (let r = 0; r < DEFAULT_REGIONS.length; r += 1) {
        const sku = `AUR-1001-${String(seq).padStart(4, '0')}`
        rows.push({
          sku,
          color: DEFAULT_COLORS[c],
          edition: DEFAULT_EDITIONS[e],
          region: DEFAULT_REGIONS[r],
          price: 299 + e * 40 + r * 15,
          stock: 24 + ((seq * 13) % 90),
          warehouse: DEFAULT_WAREHOUSES[seq % DEFAULT_WAREHOUSES.length],
          listingDate: `2026-01-${String(10 + (seq % 18)).padStart(2, '0')}`,
          weight: 280 + e * 12,
          volume: 2640 + r * 120
        })
        seq += 1
      }
    }
  }
  return rows
}

/** Initial state for the Product Detail & SKU Editor screen (`prod-1001`). */
export const initialSkuEditor: ISkuEditorState = {
  productId: 'prod-1001',
  productName: 'Aurora Studio ANC Headphones',
  basePrice: 299,
  colors: DEFAULT_COLORS,
  editions: DEFAULT_EDITIONS,
  regions: DEFAULT_REGIONS,
  skus: buildInitialSkus(),
  bulkPrice: 279,
  dirty: false,
  saveStatus: 'saved',
  previewAsset: 'icosahedron',
  uploadProgress: 0,
  uploadedUrl: '',
  lastCopiedSku: '',
  conflictFlag: false,
  caughtCode: 'none'
}

/** Built-in store backing the Product Detail & SKU matrix editor. */
export default defineStore({
  initial: 'initialSkuEditor',
  scope: 'app'
})
