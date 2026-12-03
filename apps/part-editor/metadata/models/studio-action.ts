/** Generic structured editor action input payload (node id, op, value, address, or payload). */
import { defineModel } from '@migaia/part-host'

export default defineModel({
  fields: {
    id: { type: 'string', default: '' },
    kind: { type: 'string', default: '' },
    op: { type: 'string', default: '' },
    name: { type: 'string', default: '' },
    address: { type: 'string', default: '' },
    project: { type: 'string', default: '' },
    command: { type: 'string', default: '' },
    config: { type: 'object', default: {} },
    payload: { type: 'object', default: {} },
    spec: { type: 'object', default: {} },
    create: { type: 'boolean', default: false },
    previewOnly: { type: 'boolean', default: false }
  }
})
