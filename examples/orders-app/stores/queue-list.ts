import { defineStore } from '@migaia/part-host'

/** One queued work item rendered in the Wave 3 patch `insert`/`move` demo list. */
export type IQueueItem = {
  readonly id: string
  readonly label: string
}

/** State shape of the queue list store exercising State R4 `insert` and `move` patch ops. */
export type IQueueListState = {
  readonly items: readonly IQueueItem[]
  readonly seq: number
}

/** Initial queue list state with three deterministic seed entries. */
export const initialQueue: IQueueListState = {
  items: [
    { id: 'q-1', label: 'Validate invoice' },
    { id: 'q-2', label: 'Reserve stock' },
    { id: 'q-3', label: 'Dispatch parcel' }
  ],
  seq: 4
}

/** App-scoped list store modified via structural-sharing `insert` and `move` patches. */
export default defineStore({ initial: 'initialQueue', scope: 'app' })
