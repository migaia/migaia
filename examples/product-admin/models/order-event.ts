/** Data of one order event the stream pushes: the order that advanced and its new status. */
import { defineModel } from '@migaia/part-host'

export default defineModel({
  fields: {
    id: { type: 'string', required: true },
    orderNumber: { type: 'string', required: true },
    status: { type: 'string', required: true },
    at: { type: 'string', required: true }
  }
})
