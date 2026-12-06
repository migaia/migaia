/**
 * Sample commerce data of the Demo back office API: 2,000 products, flagship `prod-1001` with a
 * 10x10x10 matrix of 1,000 SKUs, a category tree, 60 orders with one locked, carriers and the
 * dashboard series. Every value is derived from its index, so each start gives the same data.
 */
import {
  CATALOG_BRANDS,
  CATALOG_TEMPLATES,
  FLAGSHIP_BUNDLES,
  FLAGSHIP_COLORS,
  FLAGSHIP_EDITIONS,
  MOCK_CUSTOMERS,
  SERIES_TAGS,
  WAREHOUSES,
  type IMockAdminDataset,
  type IMockCarrier,
  type IMockCategory,
  type IMockOrder,
  type IMockProduct,
  type IMockSku
} from './types.ts'

export type { IMockAdminDataset, IMockCarrier, IMockCategory, IMockOrder, IMockProduct, IMockSku }

/** Builds the 1,000-SKU matrix (`10 x 10 x 10`) for flagship product `prod-1001`. */
function buildFlagshipSkus(): readonly IMockSku[] {
  /** Pre-allocated SKU records in deterministic axis order. */
  const skus: IMockSku[] = []
  /** Base epoch for staggered SKU listing timestamps (2026-01-01 UTC). */
  const baseMs = Date.UTC(2026, 0, 1, 9, 0, 0)
  /** Running 1-based SKU counter. */
  let seq = 1
  for (let c = 0; c < FLAGSHIP_COLORS.length; c += 1) {
    for (let e = 0; e < FLAGSHIP_EDITIONS.length; e += 1) {
      for (let b = 0; b < FLAGSHIP_BUNDLES.length; b += 1) {
        /** Unit price. */
        const price = 329 + e * 24 + b * 15 + (c % 3) * 5
        /** Units in stock. */
        const stock = (seq * 17 + c * 7 + e * 3) % 140
        /** Weight in grams. */
        const weight = 278 + e * 6 + b * 14
        /** Volume in cubic centimetres. */
        const volume = 2640 + b * 180 + e * 40
        skus.push({
          skuCode: `AUR-1001-${String(seq).padStart(4, '0')}`,
          attrs: {
            Color: FLAGSHIP_COLORS[c],
            Edition: FLAGSHIP_EDITIONS[e],
            Bundle: FLAGSHIP_BUNDLES[b]
          },
          price,
          stock,
          volume,
          weight,
          size: `${192 + (b % 4) * 8}x${168 + (e % 3) * 4}x${82 + (b % 3) * 6} mm`,
          listingTime: new Date(baseMs + seq * 3_600_000).toISOString()
        })
        seq += 1
      }
    }
  }
  return skus
}

/** Builds the initial hierarchical e-commerce categories with attributes and variations. */
function buildInitialCategories(): IMockCategory[] {
  return [
    {
      id: 'electronics',
      name: 'Electronics',
      parentId: null,
      attributes: ['Warranty', 'Voltage'],
      variations: ['Color', 'Edition'],
      productIds: []
    },
    {
      id: 'audio',
      name: 'Audio',
      parentId: 'electronics',
      attributes: ['Driver Size', 'ANC Rating', 'Battery Hours'],
      variations: ['Color', 'Edition', 'Bundle'],
      productIds: []
    },
    {
      id: 'laptops',
      name: 'Laptops',
      parentId: 'electronics',
      attributes: ['CPU', 'Memory', 'Display'],
      variations: ['Color', 'Storage', 'Keyboard'],
      productIds: []
    },
    {
      id: 'phones',
      name: 'Phones',
      parentId: 'electronics',
      attributes: ['Chipset', 'IP Rating'],
      variations: ['Color', 'Storage', 'Region'],
      productIds: []
    },
    {
      id: 'apparel',
      name: 'Apparel',
      parentId: null,
      attributes: ['Fabric', 'Care'],
      variations: ['Color', 'Size'],
      productIds: []
    },
    {
      id: 'outerwear',
      name: 'Outerwear',
      parentId: 'apparel',
      attributes: ['Waterproof Rating', 'Insulation'],
      variations: ['Color', 'Size'],
      productIds: []
    },
    {
      id: 'footwear',
      name: 'Footwear',
      parentId: 'apparel',
      attributes: ['Midsole', 'Drop mm'],
      variations: ['Color', 'EU Size'],
      productIds: []
    },
    {
      id: 'home',
      name: 'Home & Living',
      parentId: null,
      attributes: ['Material', 'Finish'],
      variations: ['Finish', 'Dimensions'],
      productIds: []
    },
    {
      id: 'lighting',
      name: 'Lighting',
      parentId: 'home',
      attributes: ['CRI', 'Color Temp K'],
      variations: ['Finish', 'Plug Type'],
      productIds: []
    },
    {
      id: 'furniture',
      name: 'Furniture',
      parentId: 'home',
      attributes: ['Timber', 'Load kg'],
      variations: ['Finish', 'Width cm'],
      productIds: []
    },
    {
      id: 'accessories',
      name: 'Accessories',
      parentId: null,
      attributes: ['Material', 'Weight g'],
      variations: ['Color', 'Capacity'],
      productIds: []
    },
    {
      id: 'bags',
      name: 'Bags & Travel',
      parentId: 'accessories',
      attributes: ['Denier', 'Laptop Fit'],
      variations: ['Color', 'Volume'],
      productIds: []
    },
    {
      id: 'wearables',
      name: 'Wearables',
      parentId: 'accessories',
      attributes: ['Case Material', 'ATM Rating'],
      variations: ['Color', 'Band'],
      productIds: []
    }
  ]
}

/** Builds the 2,000 realistic e-commerce products and populates category links. */
function buildProducts(categories: readonly IMockCategory[]): {
  readonly products: IMockProduct[]
  readonly productsById: Map<string, IMockProduct>
} {
  /** Category index for O(1) linked-product attachment. */
  const catById = new Map<string, IMockCategory>()
  for (const cat of categories) catById.set(cat.id, cat)

  /** Generated catalog array. */
  const products: IMockProduct[] = []
  /** O(1) lookup map by product id. */
  const productsById = new Map<string, IMockProduct>()
  /** Flagship 1,000-SKU matrix attached to `prod-1001`. */
  const flagshipSkus = buildFlagshipSkus()
  /** Base timestamp for staggered product listings (2025-10-01 UTC). */
  const baseMs = Date.UTC(2025, 9, 1, 8, 0, 0)

  /** Flagship product carrying the 1,000-SKU matrix. */
  const flagship: IMockProduct = {
    id: 'prod-1001',
    sku: 'AUR-1001',
    name: 'Aurora Studio ANC Headphones',
    brand: 'Aurora',
    categoryId: 'audio',
    parentCategoryId: 'electronics',
    price: 349,
    compareAtPrice: 419,
    cost: 162,
    stock: 1840,
    status: 'active',
    promotion: true,
    gift: false,
    banned: false,
    listingTime: '2026-01-12T09:00:00.000Z',
    promoTime: '2026-11-20T00:00:00.000Z',
    rating: 4.9,
    sales30d: 1248,
    imageUrl: '/assets/products/aurora-anc.webp',
    attributes: { 'Driver Size': '45mm Beryllium', 'ANC Rating': '-46 dB', 'Battery Hours': '62h' },
    variations: [
      { name: 'Color', values: [...FLAGSHIP_COLORS] },
      { name: 'Edition', values: [...FLAGSHIP_EDITIONS] },
      { name: 'Bundle', values: [...FLAGSHIP_BUNDLES] }
    ],
    skuCount: flagshipSkus.length,
    skus: flagshipSkus
  }
  products.push(flagship)
  productsById.set(flagship.id, flagship)
  catById.get('audio')?.productIds.push(flagship.id)

  for (let i = 1; i < 2000; i += 1) {
    /** Product number. */
    const num = 1001 + i
    /** Product template. */
    const tpl = CATALOG_TEMPLATES[i % CATALOG_TEMPLATES.length]
    /** Brand. */
    const brand = CATALOG_BRANDS[(i * 3) % CATALOG_BRANDS.length]
    /** Series tag. */
    const series = SERIES_TAGS[(i * 7) % SERIES_TAGS.length]
    /** Record id. */
    const id = `prod-${num}`
    /** SKU code. */
    const sku = `${brand.slice(0, 3).toUpperCase()}-${num}`
    /** Whether on promotion. */
    const promotion = i % 4 === 0
    /** Whether a gift item. */
    const gift = i % 9 === 0
    /** Whether banned from sale. */
    const banned = i % 37 === 0
    /** Unit price. */
    const price = Math.round(tpl.basePrice * (0.8 + ((i * 13) % 45) / 100) * 100) / 100
    /** Units in stock. */
    const stock = banned ? 0 : (i * 29) % 320
    /** Listing time. */
    const listingIso = new Date(baseMs + i * 14_400_000).toISOString()
    /** Promotion start, or null without one. */
    const promoIso = promotion ? new Date(baseMs + (i + 40) * 14_400_000).toISOString() : null
    /** Generated product. */
    const product: IMockProduct = {
      id,
      sku,
      name: `${brand} ${tpl.noun} ${series} ${100 + (i % 90)}`,
      brand,
      categoryId: tpl.cat,
      parentCategoryId: tpl.parent,
      price,
      ...(promotion ? { compareAtPrice: Math.round(price * 1.18 * 100) / 100 } : {}),
      cost: Math.round(price * 0.48 * 100) / 100,
      stock,
      status: banned ? 'archived' : i % 15 === 0 ? 'draft' : 'active',
      promotion,
      gift,
      banned,
      listingTime: listingIso,
      promoTime: promoIso,
      rating: Math.round((3.8 + ((i * 11) % 12) / 10) * 10) / 10,
      sales30d: banned ? 0 : (i * 19) % 640,
      imageUrl: `/assets/products/${tpl.cat}-${(i % 8) + 1}.webp`,
      attributes: { Weight: `${tpl.weight}g`, Dimensions: `${tpl.dims} mm`, Warranty: '24 months' },
      variations: [
        { name: 'Color', values: [FLAGSHIP_COLORS[i % 10], FLAGSHIP_COLORS[(i + 3) % 10]] },
        { name: 'Edition', values: ['Standard', 'Pro'] }
      ],
      skuCount: 2,
      skus: [
        {
          skuCode: `${sku}-01`,
          attrs: { Color: FLAGSHIP_COLORS[i % 10], Edition: 'Standard' },
          price,
          stock: Math.ceil(stock / 2),
          volume: 1850,
          weight: tpl.weight,
          size: `${tpl.dims} mm`,
          listingTime: listingIso
        },
        {
          skuCode: `${sku}-02`,
          attrs: { Color: FLAGSHIP_COLORS[(i + 3) % 10], Edition: 'Pro' },
          price: Math.round(price * 1.12 * 100) / 100,
          stock: Math.floor(stock / 2),
          volume: 1920,
          weight: tpl.weight + 25,
          size: `${tpl.dims} mm`,
          listingTime: listingIso
        }
      ]
    }
    products.push(product)
    productsById.set(id, product)
    catById.get(tpl.cat)?.productIds.push(id)
  }
  return { products, productsById }
}

/** Builds realistic orders, carriers, and dashboard analytics time series. */
export function createMockAdminDataset(): IMockAdminDataset {
  /** Category rows. */
  const categories = buildInitialCategories()
  /** Products and their id index. */
  const { products, productsById } = buildProducts(categories)
  /** Shipping carriers. */
  const carriers: readonly IMockCarrier[] = [
    {
      id: 'dhl-express',
      name: 'DHL Express',
      code: 'DHL',
      transitDays: 3,
      baseRate: 18.5,
      supportsColdChain: true,
      supportsHazmat: true
    },
    {
      id: 'fedex-priority',
      name: 'FedEx Priority',
      code: 'FDX',
      transitDays: 2,
      baseRate: 22.0,
      supportsColdChain: true,
      supportsHazmat: false
    },
    {
      id: 'ups-worldwide',
      name: 'UPS Worldwide',
      code: 'UPS',
      transitDays: 4,
      baseRate: 15.75,
      supportsColdChain: false,
      supportsHazmat: true
    },
    {
      id: 'sf-intl',
      name: 'SF International',
      code: 'SFI',
      transitDays: 3,
      baseRate: 14.2,
      supportsColdChain: true,
      supportsHazmat: false
    },
    {
      id: 'yamato',
      name: 'Yamato Transport',
      code: 'YMT',
      transitDays: 2,
      baseRate: 12.8,
      supportsColdChain: true,
      supportsHazmat: false
    },
    {
      id: 'db-schenker',
      name: 'DB Schenker',
      code: 'DBS',
      transitDays: 6,
      baseRate: 29.0,
      supportsColdChain: false,
      supportsHazmat: true
    }
  ]

  /** Orders. */
  const orders: IMockOrder[] = []
  /** Orders by id. */
  const ordersById = new Map<string, IMockOrder>()
  /** Order statuses cycled across the generated orders. */
  const statuses: readonly IMockOrder['status'][] = [
    'pending',
    'paid',
    'packed',
    'shipped',
    'delivered'
  ]
  /** Order that refuses to advance. */
  const lockedOrder: IMockOrder = {
    id: 'ord-lock-1',
    orderNumber: 'ORD-2026-9001',
    customerName: 'Hannah Lindqvist',
    customerEmail: 'hannah.lindqvist@nordicmail.se',
    warehouse: 'Frankfurt',
    carrier: 'DHL Express',
    status: 'shipped',
    locked: true,
    total: 1248.5,
    itemCount: 3,
    createdAt: '2026-11-22T08:15:00.000Z',
    updatedAt: '2026-11-24T11:30:00.000Z'
  }
  orders.push(lockedOrder)
  ordersById.set(lockedOrder.id, lockedOrder)

  for (let i = 1; i < 60; i += 1) {
    /** Customer name and email. */
    const cust = MOCK_CUSTOMERS[i % MOCK_CUSTOMERS.length]
    /** Record id. */
    const id = `ord-${1000 + i}`
    /** Creation time. */
    const createdMs = Date.UTC(2026, 10, 1, 9, 0, 0) + i * 28_800_000
    /** Generated order. */
    const order: IMockOrder = {
      id,
      orderNumber: `ORD-2026-${9001 + i}`,
      customerName: cust[0],
      customerEmail: cust[1],
      warehouse: WAREHOUSES[i % WAREHOUSES.length],
      carrier: carriers[i % carriers.length].name,
      status: statuses[i % statuses.length],
      locked: false,
      total: Math.round((145 + ((i * 73) % 1850)) * 100) / 100,
      itemCount: 1 + (i % 6),
      createdAt: new Date(createdMs).toISOString(),
      updatedAt: new Date(createdMs + 7_200_000).toISOString()
    }
    orders.push(order)
    ordersById.set(id, order)
  }

  /** Daily revenue series of 30 days. */
  const revenueTrend: {
    readonly date: string
    readonly revenue: number
    readonly orders: number
    readonly conversionRate: number
  }[] = []
  /** Daily price candles of 30 days. */
  const priceHistory: {
    readonly time: string
    readonly open: number
    readonly high: number
    readonly low: number
    readonly close: number
    readonly volume: number
  }[] = []
  /** Closing price of the previous day. */
  let prevClose = 338
  for (let d = 0; d < 30; d += 1) {
    /** Day as `YYYY-MM-DD`. */
    const dayIso = new Date(Date.UTC(2026, 9, 27 + d)).toISOString().slice(0, 10)
    /** Revenue of the day. */
    const rev = 42500 + ((d * 4871) % 28000) + d * 620
    revenueTrend.push({
      date: dayIso,
      revenue: rev,
      orders: Math.round(rev / 268),
      conversionRate: Math.round((2.9 + ((d * 7) % 14) / 10) * 100) / 100
    })
    /** Opening price. */
    const open = prevClose
    /** Closing price. */
    const close = Math.max(299, Math.min(395, open + (((d * 13) % 15) - 6)))
    /** Highest price. */
    const high = Math.max(open, close) + 4 + (d % 5)
    /** Lowest price. */
    const low = Math.min(open, close) - 3 - (d % 4)
    prevClose = close
    priceHistory.push({ time: dayIso, open, high, low, close, volume: 180 + ((d * 53) % 240) })
  }

  /** Revenue share by top-level category. */
  const categoryShare = [
    { category: 'Electronics', revenue: 942800, share: 0.48, units: 2840 },
    { category: 'Apparel', revenue: 431200, share: 0.22, units: 1960 },
    { category: 'Home & Living', revenue: 352900, share: 0.18, units: 1120 },
    { category: 'Accessories', revenue: 235400, share: 0.12, units: 1580 }
  ]

  /** Weekly utilization by warehouse. */
  const warehouseHeatmap: {
    readonly warehouse: string
    readonly week: string
    readonly utilization: number
    readonly units: number
  }[] = []
  for (let w = 0; w < WAREHOUSES.length; w += 1) {
    for (let wk = 1; wk <= 8; wk += 1) {
      /** Utilization percent. */
      const util = 48 + ((w * 11 + wk * 9) % 46)
      warehouseHeatmap.push({
        warehouse: WAREHOUSES[w],
        week: `W${wk}`,
        utilization: util,
        units: util * 420
      })
    }
  }

  return {
    products,
    productsById,
    categories,
    carriers,
    orders,
    ordersById,
    warehouses: WAREHOUSES,
    revenueTrend,
    categoryShare,
    priceHistory,
    warehouseHeatmap,
    liveTickSeq: 1
  }
}
