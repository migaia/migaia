import { defineStore } from '@migaia/part-host'

/** Bulk-edit selection tray state managed by native Zustand (`emit: 'zustand'`). */
export type IBulkTrayState = {
  /** Selected product ids as a keyed record, so each table row reads its own flag in O(1). */
  readonly selected: Readonly<Record<string, true>>
  readonly count: number
  readonly lastBulkAction: string
}

/** Initial empty bulk-edit tray state. */
export const initialBulkTray: IBulkTrayState = {
  selected: {},
  count: 0,
  lastBulkAction: 'idle'
}

/** Pluggable Zustand store (`emit: 'zustand'`) powering the Products bulk-edit selection tray. */
export default defineStore({
  initial: 'initialBulkTray',
  emit: 'zustand',
  scope: 'app'
})
