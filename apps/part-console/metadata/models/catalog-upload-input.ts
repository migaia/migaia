import { defineModel } from '@migaia/part-host'

/** Input of `resource:catalog.upload`: one file sent as a project asset. */
export default defineModel({
  fields: {
    base: { type: 'string', label: 'Project assets path', required: true },
    name: { type: 'string', label: 'Asset name', required: true },
    file: { type: 'object', label: 'File to upload', required: true }
  }
})
