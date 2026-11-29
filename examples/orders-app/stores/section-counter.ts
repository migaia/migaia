import { defineStore } from '@migaia/part-host'

/**
 * Section-scoped counter store: one independent instance per node declaring `sectionStore` (Item
 * 11).
 */
export default defineStore({ initial: 'initial', scope: 'section' })

/** Initial state for a section-scoped counter. */
export const initial = { count: 0, text: '0' }
