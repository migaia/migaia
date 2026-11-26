/** Project-scoped request payload referencing `<org>/<name>`, optional page, node id, or relPath. */
import { defineModel } from '@migaia/part-host'

export default defineModel({
  fields: {
    project: { type: 'string', default: '' },
    pageId: { type: 'string', default: '' },
    nodeId: { type: 'string', default: '' },
    relPath: { type: 'string', default: '' },
    page: { type: 'object', default: {} },
    immediate: { type: 'boolean', default: false }
  }
})
