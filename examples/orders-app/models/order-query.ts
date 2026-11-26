/** Filter and query input model for `orders-app`. */
import { defineModel } from '@migaia/part-host'

export default defineModel({
  fields: {
    status: { type: 'string' },
    search: { type: 'string' }
  }
})
