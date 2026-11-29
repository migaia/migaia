import { defineStore } from '@migaia/part-host'

/** Page-scoped counter store: one independent instance per mounted page (Item 11). */
export default defineStore({ initial: 'initial', scope: 'page' })

/** Initial state for a page-scoped counter. */
export const initial = { count: 0, text: '0' }
