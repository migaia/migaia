import { defineModel } from '@migaia/part-host'

/** Project creation validation model enforcing slug format and required project title. */
export default defineModel({
  fields: {
    newProjectId: {
      type: 'string',
      label: 'Project ID',
      default: '',
      required: true,
      pattern: '^[a-z0-9][a-z0-9-]*$',
      message: 'Project ID must be lowercase alphanumeric with hyphens'
    },
    newProjectTitle: {
      type: 'string',
      label: 'Project Title',
      default: '',
      required: true,
      minLength: 2,
      message: 'Project title must be at least 2 characters'
    },
    newProjectPreset: {
      type: 'string',
      label: 'Preset',
      default: 'nova-zinc'
    }
  }
})
