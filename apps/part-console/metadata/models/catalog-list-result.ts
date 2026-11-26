import { defineModel } from '@migaia/part-host'

/** Collection output contract for catalog list read operations. */
export default defineModel({
  fields: {
    items: { type: 'array', label: 'Result items', required: true }
  }
})
