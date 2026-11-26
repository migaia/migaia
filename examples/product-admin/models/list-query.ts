/** Shared query input contract model for paginated list and filter operations. */
import { defineModel } from '@migaia/part-host'

export default defineModel({
  fields: {
    status: { type: 'string' },
    search: { type: 'string' },
    category: { type: 'string' },
    stock: { type: 'string' },
    pageIndex: { type: 'number' },
    pageSize: { type: 'number' },
    id: { type: 'string' }
  }
})
