import { defineModel } from '@migaia/part-host'

/** Calls the project agent made after a cursor. */
export default defineModel({
  fields: {
    cursor: { type: 'number', label: 'Cursor to ask from next', required: true },
    items: { type: 'array', label: 'Agent calls after the asked cursor', required: true }
  }
})
