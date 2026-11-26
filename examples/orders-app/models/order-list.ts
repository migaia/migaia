/** Order list response model for `orders-app`. */
import { defineModel } from '@migaia/part-host'

export default defineModel({
  fields: {
    items: { type: 'array' },
    total: { type: 'number' }
  }
})
