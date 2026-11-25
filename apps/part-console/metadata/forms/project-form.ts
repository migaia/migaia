import { defineForm } from '@migaia/part-host'

/** Project creation form validation contract enforcing kebab-case project-id and title rules. */
export default defineForm({
  store: 'forms',
  onSubmit: 'console-action',
  fields: [
    {
      name: 'newProjectId',
      label: 'Project ID',
      defaultValue: '',
      rules: {
        required: 'Project ID is required',
        pattern: {
          value: '^[a-z0-9][a-z0-9-]*$',
          message: 'Project ID must be lowercase alphanumeric kebab-case'
        }
      }
    },
    {
      name: 'newProjectTitle',
      label: 'Project Title',
      defaultValue: '',
      rules: {
        required: 'Project title is required',
        minLength: { value: 2, message: 'Project title must be at least 2 characters' }
      }
    },
    {
      name: 'newProjectPreset',
      label: 'Preset',
      defaultValue: 'nova-zinc',
      rules: {
        required: 'Preset is required'
      }
    }
  ]
})
