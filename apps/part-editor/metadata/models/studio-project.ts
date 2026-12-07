/**
 * Project-scoped request payload referencing `<org>/<name>`, optional page, node id, relPath, or
 * agent feed cursor (`after`), or catalog revision (`rev`).
 */
import { defineModel } from '@migaia/part-host'

export default defineModel({
  fields: {
    project: { type: 'string', default: '' },
    pageId: { type: 'string', default: '' },
    nodeId: { type: 'string', default: '' },
    relPath: { type: 'string', default: '' },
    page: { type: 'object', default: {} },
    immediate: { type: 'boolean', default: false },
    after: { type: 'number', default: 0 },
    rev: { type: 'number', default: 0 }
  }
})
