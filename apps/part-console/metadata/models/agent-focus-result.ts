import { defineModel } from '@migaia/part-host'

/** Assignment held for the project agent. */
export default defineModel({
  fields: {
    focus: { type: 'object', label: 'Current assignment, or null' },
    endpoint: { type: 'string', label: 'Address an agent connects to' }
  }
})
