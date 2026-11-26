/** Input contract model for `effect:sku-actions`. */
import { defineModel } from '@migaia/part-host'

export default defineModel({
  fields: {
    op: { type: 'string' },
    rowKey: { type: 'string' },
    column: { type: 'string' },
    value: { type: 'string' },
    sku: { type: 'string' },
    axis: { type: 'string' },
    values: { type: 'object' },
    fileName: { type: 'string' },
    payloadBytes: { type: 'number' }
  }
})
