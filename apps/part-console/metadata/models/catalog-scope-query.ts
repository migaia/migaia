import { defineModel } from '@migaia/part-host'

/** Scope coordinates passed to tenant, workspace, and project catalog read operations. */
export default defineModel({
  fields: {
    tenant: { type: 'string', label: 'Tenant id' },
    workspace: { type: 'string', label: 'Workspace id' },
    project: { type: 'string', label: 'Project id' }
  }
})
