import { defineForm } from '@migaia/part-host'

/** Node property inspector validation contract for self-hosted Part Studio. */
export default defineForm({
  store: 'editor',
  onSubmit: 'studio-action',
  fields: [
    {
      name: 'propNodeId',
      label: 'Node ID',
      defaultValue: 'hero-chart',
      rules: {
        required: 'Node ID is required',
        pattern: {
          value: '^[a-z0-9][a-z0-9-]*$',
          message: 'Node ID must be lowercase kebab-case'
        }
      }
    },
    {
      name: 'propTitle',
      label: 'Title',
      defaultValue: 'Revenue Telemetry',
      rules: {
        required: 'Title is required',
        minLength: { value: 2, message: 'Title must be at least 2 characters' }
      }
    },
    {
      name: 'propHeight',
      label: 'Height',
      defaultValue: '320',
      rules: {
        required: 'Height is required',
        min: { value: 80, message: 'Height must be at least 80px' },
        max: { value: 2000, message: 'Height must be at most 2000px' }
      }
    }
  ]
})
