import { defineDerive } from '@migaia/part-host'
import type { ISkuRow } from '../stores/sku-editor.ts'

/** Input slice read by `sku-cartesian` from `sku-editor`. */
type ISkuCartesianInputs = {
  readonly 'sku-editor': {
    readonly colors: readonly string[]
    readonly editions: readonly string[]
    readonly regions: readonly string[]
    readonly basePrice: number
  }
}

/** Fulfillment warehouse choices assigned deterministically across new SKUs (fixed 5-element tuple). */
const WAREHOUSE_CYCLE = ['Shenzhen', 'Shanghai', 'Frankfurt', 'Dallas', 'Tokyo'] as const

/** Builds a stable composite lookup key for a `(color, edition, region)` combination. */
function comboKey(color: string, edition: string, region: string): string {
  return `${color}\u0000${edition}\u0000${region}`
}

/**
 * Incrementally computes the Cartesian product of `colors x editions x regions` in O(N), reusing
 * the exact `===` `ISkuRow` object reference from `prevResult` for every unchanged combination.
 */
export function computeSkuCartesian(
  inputs: ISkuCartesianInputs,
  prevResult: readonly ISkuRow[] | undefined,
  _changedKeys: readonly string[]
): readonly ISkuRow[] {
  const editor = inputs['sku-editor']
  const colors = editor.colors
  const editions = editor.editions
  const regions = editor.regions
  const basePrice =
    Number.isFinite(editor.basePrice) && editor.basePrice > 0 ? editor.basePrice : 299

  /** O(1) index of existing SKU row objects keyed by composite variation tuple. */
  const prevByCombo = new Map<string, ISkuRow>()
  if (Array.isArray(prevResult)) {
    for (const row of prevResult) {
      prevByCombo.set(comboKey(row.color, row.edition, row.region), row)
    }
  }

  /** Next Cartesian SKU list preserving untouched row object identity. */
  const next: ISkuRow[] = []
  /** Monotonic 1-based counter for newly generated SKU codes. */
  let seq = 1
  for (let c = 0; c < colors.length; c += 1) {
    const color = colors[c]
    for (let e = 0; e < editions.length; e += 1) {
      const edition = editions[e]
      for (let r = 0; r < regions.length; r += 1) {
        const region = regions[r]
        const existing = prevByCombo.get(comboKey(color, edition, region))
        if (existing !== undefined) {
          next.push(existing)
        } else {
          next.push({
            sku: `AUR-1001-${String(seq).padStart(4, '0')}`,
            color,
            edition,
            region,
            price: basePrice + e * 40 + r * 15,
            stock: 20 + ((seq * 11) % 85),
            warehouse: WAREHOUSE_CYCLE[seq % WAREHOUSE_CYCLE.length],
            listingDate: `2026-01-${String(10 + (seq % 18)).padStart(2, '0')}`,
            weight: 280 + e * 12,
            volume: 2640 + r * 120
          })
        }
        seq += 1
      }
    }
  }
  return next
}

/** Incremental chunk-scheduled Cartesian SKU matrix derive preserving `===` identity (State R17). */
export default defineDerive({
  reads: ['sku-editor.colors', 'sku-editor.editions', 'sku-editor.regions', 'sku-editor.basePrice'],
  compute: 'computeSkuCartesian',
  incremental: true,
  schedule: { mode: 'idle', chunk: 100 }
})
