import { z } from 'zod'
import { defineModel } from '@migaia/part-host'

/** Common base fields shared across all four `productType` branches. */
const baseProductFields = {
  name: z.string().trim().min(2, 'Product name must be at least 2 characters'),
  sku: z.string().trim().min(3, 'SKU code must be at least 3 characters'),
  categoryId: z.string().trim().min(1, 'Category is required'),
  price: z.coerce.number().positive('Price must be greater than 0')
}

/** Physical goods branch requiring `weight` and `carrierId` ONLY when `shippingMethod === 'paid'`. */
const physicalBranch = z.object({
  ...baseProductFields,
  productType: z.literal('physical'),
  shippingMethod: z.enum(['free', 'paid']),
  weight: z.coerce.number().optional(),
  carrierId: z.string().optional()
})

/** Digital license branch requiring `seatCount` and `expiryDate` ONLY when `licenseType === 'team'`. */
const digitalBranch = z.object({
  ...baseProductFields,
  productType: z.literal('digital'),
  licenseType: z.enum(['single', 'team']),
  downloadUrl: z.string().trim().min(5, 'Download URL is required'),
  seatCount: z.coerce.number().optional(),
  expiryDate: z.string().optional()
})

/** Service offering branch requiring duration and support tier. */
const serviceBranch = z.object({
  ...baseProductFields,
  productType: z.literal('service'),
  durationMinutes: z.coerce.number().min(15, 'Duration must be at least 15 minutes'),
  supportTier: z.enum(['standard', 'priority', 'enterprise'])
})

/** Bundle offering branch requiring at least 2 bundled SKU codes. */
const bundleBranch = z.object({
  ...baseProductFields,
  productType: z.literal('bundle'),
  bundleSkus: z.array(z.string().min(1)).min(2, 'Select at least 2 SKUs for a bundle')
})

/** Discriminated-union Zod v4 Standard Schema v1 for creating a new e-commerce product (D21 + D22). */
export const newProductValibotSchema = z
  .discriminatedUnion('productType', [physicalBranch, digitalBranch, serviceBranch, bundleBranch])
  .superRefine((data, ctx) => {
    if (data.productType === 'physical' && data.shippingMethod === 'paid') {
      if (typeof data.weight !== 'number' || !Number.isFinite(data.weight) || data.weight <= 0) {
        ctx.addIssue({
          code: 'custom',
          path: ['weight'],
          message: 'Weight (g) is required for paid shipping'
        })
      }
      if (!data.carrierId || data.carrierId.trim().length === 0) {
        ctx.addIssue({
          code: 'custom',
          path: ['carrierId'],
          message: 'Carrier is required for paid shipping'
        })
      }
    }
    if (data.productType === 'digital' && data.licenseType === 'team') {
      if (
        typeof data.seatCount !== 'number' ||
        !Number.isFinite(data.seatCount) ||
        data.seatCount < 2
      ) {
        ctx.addIssue({
          code: 'custom',
          path: ['seatCount'],
          message: 'Team license requires at least 2 seats'
        })
      }
      if (!data.expiryDate || data.expiryDate.trim().length === 0) {
        ctx.addIssue({
          code: 'custom',
          path: ['expiryDate'],
          message: 'Expiry date is required for team licenses'
        })
      }
    }
  })

/** Discriminated-union branch field map for unregistering inactive branch inputs on switch. */
export const NEW_PRODUCT_BRANCH_FIELDS: Readonly<Record<string, readonly string[]>> = {
  physical: ['shippingMethod', 'weight', 'carrierId'],
  digital: ['licenseType', 'downloadUrl', 'seatCount', 'expiryDate'],
  service: ['durationMinutes', 'supportTier'],
  bundle: ['bundleSkus']
}

/** Inferred Zod new-product form value shape. */
export type INewProductZodValues = z.infer<typeof newProductValibotSchema>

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
