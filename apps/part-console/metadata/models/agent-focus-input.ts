import { defineModel } from '@migaia/part-host'

/** Assignment sent to the project agent by `resource:catalog.pointAgent`. */
export default defineModel({
  fields: {
    tenant: { type: 'string', label: 'Tenant id' },
    workspace: { type: 'string', label: 'Workspace id' },
    project: { type: 'string', label: 'Project id' },
    address: { type: 'string', label: 'Address handed to the agent; empty takes it back' },
    note: { type: 'string', label: 'What the agent should do' }
  }
})
