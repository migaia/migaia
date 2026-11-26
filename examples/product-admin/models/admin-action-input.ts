/** Input contract model for `effect:admin-actions`. */
import { defineModel } from '@migaia/part-host'

export default defineModel({
  fields: {
    op: { type: 'string' },
    value: { type: 'string' },
    text: { type: 'string' },
    url: { type: 'string' }
  }
})
