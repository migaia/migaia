import { z } from 'zod'
import { defineModel } from '@migaia/part-host'

/** Zod v4 Standard Schema v1 validating Product Detail SPU metadata fields (D21). */
export const spuEditZodSchema = z.object({
  name: z.string().trim().min(2, 'Product title must be at least 2 characters'),
  sku: z.string().trim().min(3, 'SPU code must be at least 3 characters'),
  brand: z.string().trim().min(2, 'Brand is required'),
  categoryId: z.string().trim().min(1, 'Category is required'),
  price: z.coerce.number().positive('Base price must be greater than $0'),
  stock: z.coerce.number().int().min(0, 'Stock cannot be negative'),
  status: z.enum(['active', 'draft', 'archived'])
})

/** Formats a numeric SPU price with a leading `$` currency symbol (`$349.00`). */
export function formatSpuPrice(value: unknown): string {
  const num =
    typeof value === 'number' ? value : Number(String(value ?? '').replace(/[^0-9.-]/g, ''))
  if (!Number.isFinite(num)) return '$0.00'
  return `$${num.toFixed(2)}`
}

/** Parses a formatted currency string (`$349.00`, `349`) back into a numeric price. */
export function parseSpuPrice(raw: string): number {
  const cleaned = raw.replace(/[$,\s]/g, '')
  if (cleaned.length === 0) return 0
  const parsed = Number(cleaned)
  return Number.isFinite(parsed) ? Math.round(parsed * 100) / 100 : 0
}

/** SPU edit model with Zod Standard Schema and `format`/`parse` price transforms (State R17/R18). */
export default defineModel({
  schema: 'spuEditZodSchema',
  standardSchema: true,
  fields: {
    name: { type: 'string', default: 'Aurora Studio ANC Headphones', required: true, minLength: 2 },
    sku: { type: 'string', default: 'AUR-1001', required: true, minLength: 3 },
    brand: { type: 'string', default: 'Aurora', required: true, minLength: 2 },
    categoryId: { type: 'string', default: 'audio', required: true },
    price: {
      type: 'number',
      default: 349,
      required: true,
      min: 1,
      format: 'formatSpuPrice',
      parse: 'parseSpuPrice'
    },
    stock: { type: 'number', default: 1840, required: true, min: 0 },
    status: { type: 'string', default: 'active', required: true }
  }
})
