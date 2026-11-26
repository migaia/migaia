/** Input contract model for `effect:product-actions` and `products-api` writes. */
import { defineModel } from '@migaia/part-host'

export default defineModel({
  fields: {
    op: { type: 'string' },
    field: { type: 'string' },
    value: { type: 'string' },
    pageIndex: { type: 'number' },
    pageSize: { type: 'number' },
    engine: { type: 'string' },
    id: { type: 'string' },
    action: { type: 'string' },
    payload: { type: 'object' }
  }
})
