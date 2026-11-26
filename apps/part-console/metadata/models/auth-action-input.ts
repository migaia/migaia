import { defineModel } from '@migaia/part-host'

/** Input event payload for `effect:auth-action`. */
export default defineModel({
  fields: {
    action: {
      type: 'string',
      label: 'Auth action'
    }
  }
})
