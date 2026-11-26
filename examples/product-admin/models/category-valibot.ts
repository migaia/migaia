import * as v from 'valibot'
import { defineModel } from '@migaia/part-host'

/** Valibot v1.5 Standard Schema v1 for editing category metadata, attributes, and variations. */
export const categoryValibotSchema = v.object({
  id: v.pipe(v.string(), v.trim(), v.minLength(2, 'Category id must be at least 2 characters')),
  name: v.pipe(v.string(), v.trim(), v.minLength(2, 'Category name must be at least 2 characters')),
  attributesText: v.pipe(v.string(), v.trim(), v.minLength(1, 'Provide at least one attribute')),
  variationsText: v.pipe(
    v.string(),
    v.trim(),
    v.minLength(1, 'Provide at least one variation axis')
  )
})

/** Model unit validating category & attribute definitions with Valibot v1.5. */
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
