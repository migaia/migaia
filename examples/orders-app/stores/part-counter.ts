import { defineStore } from '@migaia/part-host'

/** Part-scoped counter store: one independent instance per mounted part node (Item 11). */
export default defineStore({ initial: 'initial', scope: 'part' })

/** Initial state for a part-scoped counter. */
export const initial = { count: 0, label: 'Part clicks: 0' }
