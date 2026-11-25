/**
 * Pure query-filter, CSV export, SKU validation, and category-tree helpers for `AdminMockServer`
 * (`framework/vite-mock-helpers.ts`, Wave 8).
 */
import type { IMockCategory, IMockProduct, IMockSku } from './vite-mock-types.ts'

/**
 * Parses an optional boolean query parameter (`'true'`/`'1'` -> `true`, `'false'`/`'0'` ->
 * `false`).
 */
export function parseBoolParam(raw: string | null): boolean | undefined {
  if (raw === 'true' || raw === '1') return true
  if (raw === 'false' || raw === '0') return false
  return undefined
}

/** Parses an optional finite numeric query parameter. */
export function parseNumParam(raw: string | null): number | undefined {
  if (raw === null || raw.length === 0) return undefined
  const num = Number(raw)
  return Number.isFinite(num) ? num : undefined
}

/** Escapes one CSV field cell safely per RFC 4180. */
function csvCell(value: unknown): string {
  const text = value === null || value === undefined ? '' : String(value)
  return /[",\r\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text
}

/** Formats a product list into a UTF-8 CSV buffer. */
export function buildProductsCsvBuffer(products: readonly IMockProduct[]): Buffer {
  /** Header and row lines collected in O(n). */
  const lines = [
    'id,sku,name,brand,categoryId,price,stock,status,promotion,gift,banned,listingTime,promoTime'
  ]
  for (const p of products) {
    lines.push(
      [
        p.id,
        p.sku,
        p.name,
        p.brand,
        p.categoryId,
        p.price,
        p.stock,
        p.status,
        p.promotion,
        p.gift,
        p.banned,
        p.listingTime,
        p.promoTime ?? ''
      ]
        .map(csvCell)
        .join(',')
    )
  }
  return Buffer.from(`${lines.join('\n')}\n`, 'utf8')
}

/** Filters products in O(n) across all 8 supported query parameters. */
export function filterMockProducts(
  products: readonly IMockProduct[],
  params: URLSearchParams
): IMockProduct[] {
  const q = (params.get('q') ?? params.get('search') ?? '').trim().toLowerCase()
  const category = (params.get('category') ?? params.get('categoryId') ?? '').trim()
  const promotion = parseBoolParam(params.get('promotion'))
  const gift = parseBoolParam(params.get('gift'))
  const banned = parseBoolParam(params.get('banned'))
  const status = (params.get('status') ?? '').trim()
  const minPrice = parseNumParam(params.get('minPrice') ?? params.get('priceMin'))
  const maxPrice = parseNumParam(params.get('maxPrice') ?? params.get('priceMax'))
  const minStock = parseNumParam(params.get('minStock'))
  const maxStock = parseNumParam(params.get('maxStock'))
  const stockStatus = (params.get('stockStatus') ?? '').trim()
  const listingFrom = (params.get('listingFrom') ?? '').trim()
  const listingTo = (params.get('listingTo') ?? '').trim()
  const promoFrom = (params.get('promoFrom') ?? '').trim()
  const promoTo = (params.get('promoTo') ?? '').trim()

  /** Matched product subset preserving catalog order. */
  const out: IMockProduct[] = []
  for (const p of products) {
    if (
      q.length > 0 &&
      !p.name.toLowerCase().includes(q) &&
      !p.sku.toLowerCase().includes(q) &&
      !p.brand.toLowerCase().includes(q) &&
      !p.id.toLowerCase().includes(q)
    ) {
      continue
    }
    if (
      category.length > 0 &&
      category !== 'all' &&
      p.categoryId !== category &&
      p.parentCategoryId !== category
    )
      continue
    if (promotion !== undefined && p.promotion !== promotion) continue
    if (gift !== undefined && p.gift !== gift) continue
    if (banned !== undefined && p.banned !== banned) continue
    if (status.length > 0 && status !== 'all' && p.status !== status) continue
    if (minPrice !== undefined && p.price < minPrice) continue
    if (maxPrice !== undefined && p.price > maxPrice) continue
    if (minStock !== undefined && p.stock < minStock) continue
    if (maxStock !== undefined && p.stock > maxStock) continue
    if (stockStatus === 'out_of_stock' && p.stock > 0) continue
    if (stockStatus === 'low_stock' && (p.stock === 0 || p.stock > 25)) continue
    if (stockStatus === 'in_stock' && p.stock <= 25) continue
    if (listingFrom.length > 0 && p.listingTime < listingFrom) continue
    if (listingTo.length > 0 && p.listingTime > `${listingTo}T23:59:59.999Z`) continue
    if (promoFrom.length > 0 && (!p.promoTime || p.promoTime < promoFrom)) continue
    if (promoTo.length > 0 && (!p.promoTime || p.promoTime > `${promoTo}T23:59:59.999Z`)) continue
    out.push(p)
  }
  return out
}

/** Checks whether a SKU array contains duplicate `skuCode` entries in O(n) time. */
export function hasDuplicateSkuCode(skus: readonly IMockSku[] | undefined): boolean {
  if (!Array.isArray(skus)) return false
  const seen = new Set<string>()
  for (const row of skus) {
    if (typeof row?.skuCode !== 'string' || row.skuCode.length === 0) continue
    if (seen.has(row.skuCode)) return true
    seen.add(row.skuCode)
  }
  return false
}

/** Builds a nested category tree from flat category records in O(n) time. */
export function buildCategoryTree(categories: readonly IMockCategory[]) {
  /** Tree node map keyed by category id. */
  const nodeMap = new Map<
    string,
    IMockCategory & { readonly children: (IMockCategory & { readonly children: unknown[] })[] }
  >()
  for (const cat of categories) {
    nodeMap.set(cat.id, { ...cat, children: [] })
  }
  /** Top-level category tree roots. */
  const roots: (IMockCategory & { readonly children: unknown[] })[] = []
  for (const cat of categories) {
    const node = nodeMap.get(cat.id)!
    const parent = cat.parentId ? nodeMap.get(cat.parentId) : undefined
    if (parent !== undefined) parent.children.push(node)
    else roots.push(node)
  }
  return roots
}
