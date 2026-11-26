/** Input contract model for `effect:category-actions` and `categories-api.save`. */
import { defineModel } from '@migaia/part-host'

export default defineModel({
  fields: {
    op: { type: 'string' },
    id: { type: 'string' },
    name: { type: 'string' },
    parentId: { type: 'string' },
    fromId: { type: 'string' },
    toId: { type: 'string' },
    position: { type: 'string' },
    productId: { type: 'string' },
    attributes: { type: 'array' },
    variations: { type: 'array' },
    attributesText: { type: 'string' },
    variationsText: { type: 'string' }
  }
})
