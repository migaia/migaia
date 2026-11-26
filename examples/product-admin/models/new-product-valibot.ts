import * as v from 'valibot'
import { defineModel } from '@migaia/part-host'

/** Coerced numeric schema accepting string input or finite number. */
const numericField = v.pipe(
  v.union([v.number(), v.string()]),
  v.transform((raw) =>
    typeof raw === 'number' ? raw : raw.trim() === '' ? Number.NaN : Number(raw)
  )
)

/** Common base fields shared across all four `productType` Valibot branches. */
const baseValibotFields = {
  name: v.pipe(v.string(), v.trim(), v.minLength(2, 'Product name must be at least 2 characters')),
  sku: v.pipe(v.string(), v.trim(), v.minLength(3, 'SKU code must be at least 3 characters')),
  categoryId: v.pipe(v.string(), v.trim(), v.minLength(1, 'Category is required')),
  price: v.pipe(numericField, v.number(), v.minValue(0.01, 'Price must be greater than 0'))
}

/**
 * Physical branch schema validating `weight` & `carrierId` conditionally when `shippingMethod ===
 * 'paid'`.
 */
const physicalValibotBranch = v.pipe(
  v.object({
    ...baseValibotFields,
    productType: v.literal('physical'),
    shippingMethod: v.picklist(['free', 'paid']),
    weight: v.optional(numericField),
    carrierId: v.optional(v.string())
  }),
  v.forward(
    v.check(
      (data) =>
        data.shippingMethod !== 'paid' ||
        (typeof data.weight === 'number' && Number.isFinite(data.weight) && data.weight > 0),
      'Weight (g) is required for paid shipping'
    ),
    ['weight']
  ),
  v.forward(
    v.check(
      (data) =>
        data.shippingMethod !== 'paid' ||
        (typeof data.carrierId === 'string' && data.carrierId.trim().length > 0),
      'Carrier is required for paid shipping'
    ),
    ['carrierId']
  )
)

/**
 * Digital branch schema validating `seatCount` & `expiryDate` conditionally when `licenseType ===
 * 'team'`.
 */
const digitalValibotBranch = v.pipe(
  v.object({
    ...baseValibotFields,
    productType: v.literal('digital'),
    licenseType: v.picklist(['single', 'team']),
    downloadUrl: v.pipe(v.string(), v.trim(), v.minLength(5, 'Download URL is required')),
    seatCount: v.optional(numericField),
    expiryDate: v.optional(v.string())
  }),
  v.forward(
    v.check(
      (data) =>
        data.licenseType !== 'team' ||
        (typeof data.seatCount === 'number' &&
          Number.isFinite(data.seatCount) &&
          data.seatCount >= 2),
      'Team license requires at least 2 seats'
    ),
    ['seatCount']
  ),
  v.forward(
    v.check(
      (data) =>
        data.licenseType !== 'team' ||
        (typeof data.expiryDate === 'string' && data.expiryDate.trim().length > 0),
      'Expiry date is required for team licenses'
    ),
    ['expiryDate']
  )
)

/** Service branch schema requiring duration >= 15 minutes and a valid support tier. */
const serviceValibotBranch = v.object({
  ...baseValibotFields,
  productType: v.literal('service'),
  durationMinutes: v.pipe(
    numericField,
    v.number(),
    v.minValue(15, 'Duration must be at least 15 minutes')
  ),
  supportTier: v.picklist(['standard', 'priority', 'enterprise'])
})

/** Bundle branch schema requiring at least 2 SKU selections. */
const bundleValibotBranch = v.object({
  ...baseValibotFields,
  productType: v.literal('bundle'),
  bundleSkus: v.pipe(
    v.array(v.pipe(v.string(), v.minLength(1))),
    v.minLength(2, 'Select at least 2 SKUs for a bundle')
  )
})

/** Discriminated-union Valibot v1.5 Standard Schema v1 mirroring `newProductZodSchema`. */
export const newProductValibotSchema = v.variant('productType', [
  physicalValibotBranch,
  digitalValibotBranch,
  serviceValibotBranch,
  bundleValibotBranch
])

/** Model unit wiring `newProductValibotSchema` (Standard Schema v1) and dependent-field triggers. */
export default defineModel({
  schema: 'newProductValibotSchema',
  standardSchema: true,
  dependencies: {
    shippingMethod: ['weight', 'carrierId'],
    licenseType: ['seatCount', 'expiryDate']
  },
  fields: {
    productType: { type: 'string', default: 'physical', required: true },
    name: { type: 'string', default: '', required: true, minLength: 2 },
    sku: { type: 'string', default: '', required: true, minLength: 3 },
    categoryId: { type: 'string', default: 'audio', required: true },
    price: { type: 'number', default: 199, required: true, min: 1 },
    shippingMethod: { type: 'string', default: 'free' },
    weight: { type: 'number', default: 0 },
    carrierId: { type: 'string', default: '' },
    licenseType: { type: 'string', default: 'single' },
    downloadUrl: { type: 'string', default: 'https://downloads.acme.example/release.pkg' },
    seatCount: { type: 'number', default: 5 },
    expiryDate: { type: 'string', default: '' },
    durationMinutes: { type: 'number', default: 60 },
    supportTier: { type: 'string', default: 'priority' },
    bundleSkus: { type: 'array', default: [] }
  }
})
