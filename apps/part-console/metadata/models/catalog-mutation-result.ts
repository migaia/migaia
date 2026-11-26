import { defineModel } from '@migaia/part-host'

/** Command envelope returned by `resource:catalog.mutate`. */
export default defineModel({
  fields: {
    output: { type: 'object', label: 'Command output' },
    error: { type: 'object', label: 'Command error' }
  }
})
