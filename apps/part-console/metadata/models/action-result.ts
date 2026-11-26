import { defineModel } from '@migaia/part-host'

/** Action outcome model returned by console authentication and catalog effects. */
export default defineModel({
  fields: {
    ok: { type: 'boolean', label: 'Succeeded', required: true },
    message: { type: 'string', label: 'Status message' }
  }
})
