import { defineModel } from '@migaia/part-host'

/** Input payload for `resource:catalog.mutate`. */
export default defineModel({
  fields: {
    path: { type: 'string', label: 'Relay API path', required: true },
    payload: { type: 'object', label: 'Command payload', required: true }
  }
})
