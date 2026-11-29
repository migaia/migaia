import { defineStore } from '@migaia/part-host'

/** Shop-wide display settings. */
export default defineStore({ initial: 'initial', persist: { storage: 'local', version: 1 } })

/** Currency symbol shown next to amounts and an unrelated note field for Item 3 verification. */
export const initial = { currency: '¥', note: 'demo' }
