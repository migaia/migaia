import { defineModel } from '@migaia/part-host'

/** Feed position read by `resource:catalog.agentActivity`. */
export default defineModel({
  fields: {
    tenant: { type: 'string', label: 'Tenant id' },
    workspace: { type: 'string', label: 'Workspace id' },
    project: { type: 'string', label: 'Project id' },
    after: { type: 'number', label: 'Cursor last read' }
  }
})
