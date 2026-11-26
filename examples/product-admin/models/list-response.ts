/** Shared list/entity response contract model for admin resources. */
import { defineModel } from '@migaia/part-host'

export default defineModel({
  fields: {
    items: { type: 'array' },
    total: { type: 'number' },
    pageIndex: { type: 'number' },
    pageSize: { type: 'number' },
    ok: { type: 'boolean' }
  }
})
