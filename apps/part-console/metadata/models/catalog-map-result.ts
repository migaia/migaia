import { defineModel } from '@migaia/part-host'

/** Project metadata graph output returned by `resource:catalog.projectMap`. */
export default defineModel({
  fields: {
    nodes: { type: 'array', label: 'Graph nodes', required: true },
    edges: { type: 'array', label: 'Graph edges', required: true }
  }
})
