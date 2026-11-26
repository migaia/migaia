/** Empty payload model for zero-argument editor effects and void results. */
import { defineModel } from '@migaia/part-host'

export default defineModel({
  fields: {
    ok: { type: 'boolean', default: true }
  }
})
