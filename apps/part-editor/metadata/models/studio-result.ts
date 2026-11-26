/** Standard result payload returned by editor write/command operations. */
import { defineModel } from '@migaia/part-host'

export default defineModel({
  fields: {
    ok: { type: 'boolean', default: true },
    error: { type: 'string', default: '' },
    lastWriteMs: { type: 'number', default: 0 }
  }
})
