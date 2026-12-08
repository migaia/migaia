import { defineModel } from '@migaia/part-host'

/** Output of `resource:catalog.draftVersion`: the project's current draft version. */
export default defineModel({
  fields: {
    version: { type: 'number', label: 'Draft version', required: true }
  }
})
