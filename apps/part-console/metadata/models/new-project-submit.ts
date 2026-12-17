import { defineModel } from '@migaia/part-host'

/** Payload of `effect:create-project`: the wizard's validated values (`new-project` fields). */
export default defineModel({
  fields: {
    values: { type: 'object', label: 'New project values' }
  }
})
