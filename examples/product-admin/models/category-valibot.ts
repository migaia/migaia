import { z } from 'zod'
import { defineModel } from '@migaia/part-host'

/** Zod Standard Schema v1 for editing category metadata, attributes, and variations. */
export const categoryValibotSchema = z.object({
  id: z.string().trim().min(2, 'Category id must be at least 2 characters'),
  name: z.string().trim().min(2, 'Category name must be at least 2 characters'),
  attributesText: z.string().trim().min(1, 'Provide at least one attribute'),
  variationsText: z.string().trim().min(1, 'Provide at least one variation axis')
})

/** Model unit validating category & attribute definitions with Standard Schema v1. */
export default defineModel({
  schema: 'categoryValibotSchema',
  standardSchema: true,
  fields: {
    id: { type: 'string', default: 'cat-audio', required: true, minLength: 2 },
    name: { type: 'string', default: 'Audio', required: true, minLength: 2 },
    attributesText: {
      type: 'string',
      default: 'Driver Size, ANC Rating, Battery Hours',
      required: true
    },
    variationsText: { type: 'string', default: 'Color, Edition, Bundle', required: true }
  }
})
