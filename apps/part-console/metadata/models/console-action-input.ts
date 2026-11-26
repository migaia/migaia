import { defineModel } from '@migaia/part-host'

/** Input event payload for `effect:console-action`. */
export default defineModel({
  fields: {
    action: { type: 'string', label: 'Console action' },
    mode: { type: 'string', label: 'Layout or view mode' },
    rowId: { type: 'string', label: 'Row id' },
    fieldId: { type: 'string', label: 'Field id' },
    newProjectId: { type: 'string', label: 'New project id' }
  }
})
