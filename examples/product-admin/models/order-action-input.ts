/** Input contract model for `effect:order-actions` and `orders-api.advance`. */
import { defineModel } from '@migaia/part-host'

export default defineModel({
  fields: {
    op: { type: 'string' },
    status: { type: 'string' },
    search: { type: 'string' },
    id: { type: 'string' },
    step: { type: 'number' },
    value: { type: 'string' }
  }
})
