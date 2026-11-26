/** Shared action result contract model for `examples/product-admin` effects. */
import { defineModel } from '@migaia/part-host'

export default defineModel({
  fields: {
    ok: { type: 'boolean', required: true },
    op: { type: 'string' },
    id: { type: 'string' },
    count: { type: 'number' },
    status: { type: 'string' }
  }
})
