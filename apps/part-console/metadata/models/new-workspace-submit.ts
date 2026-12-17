import { defineModel } from '@migaia/part-host'

/**
 * Payload of `effect:create-workspace`. A monorepo workspace passes the root settings the form
 * engine validated (`workspace-root` fields); a plain workspace passes nothing.
 */
export default defineModel({
  fields: {
    values: { type: 'object', label: 'Monorepo root values' }
  }
})
