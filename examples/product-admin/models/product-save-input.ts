/** Input contract model for `effect:product-save-action`. */
import { defineModel } from '@migaia/part-host'

export default defineModel({
  fields: {
    skuConflict: { type: 'boolean' }
  }
})
