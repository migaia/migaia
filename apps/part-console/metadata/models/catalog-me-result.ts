import { defineModel } from '@migaia/part-host'

/** Authenticated user and tenant list returned by `resource:catalog.me`. */
export default defineModel({
  fields: {
    user: { type: 'object', label: 'Current user' },
    tenants: { type: 'array', label: 'Accessible tenants' }
  }
})
