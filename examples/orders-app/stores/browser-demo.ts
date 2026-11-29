import { defineStore } from '@migaia/part-host'

/** One row item rendered inside the 500-row virtualized list demo (`template.virtual`). */
export type IVirtualDemoRow = {
  readonly id: string
  readonly index: number
  readonly label: string
  readonly group: string
}

/** Reactive state backing all Wave 4 browser capabilities demos on `/browser`. */
export type IBrowserDemoState = {
  readonly outsideStatus: string
  readonly outsideCount: number
  readonly exactStatus: string
  readonly exactCount: number
  readonly longpressStatus: string
  readonly swipeStatus: string
  readonly dragStatus: string
  readonly modalOpen: boolean
  readonly modalDismissReason: string
  readonly activeTheme: string
  readonly titleStatus: string
  readonly clipStatus: string
  readonly scrollStatus: string
  readonly mediaStatus: string
  readonly virtualRows: readonly IVirtualDemoRow[]
}

/** Generates `count` deterministic rows for the virtual list in O(n). */
function buildVirtualRows(count: number): readonly IVirtualDemoRow[] {
  /** Pre-allocated output array populated sequentially in one pass. */
  const rows: IVirtualDemoRow[] = []
  for (let i = 0; i < count; i += 1) {
    rows.push({
      id: `v-${i}`,
      index: i,
      label: `Virtual Row #${i}`,
      group: `G${i % 10}`
    })
  }
  return rows
}

/** Deterministic initial state for `/browser`, including 500 virtual list rows. */
export const initialBrowserDemo: IBrowserDemoState = {
  outsideStatus: 'idle',
  outsideCount: 0,
  exactStatus: 'idle',
  exactCount: 0,
  longpressStatus: 'idle',
  swipeStatus: 'idle',
  dragStatus: 'idle',
  modalOpen: false,
  modalDismissReason: 'none',
  activeTheme: 'light',
  titleStatus: 'Browser Capabilities',
  clipStatus: 'idle',
  scrollStatus: 'top',
  mediaStatus: 'ready',
  virtualRows: buildVirtualRows(500)
}

/**
 * App-scoped store driving Wave 4 modifiers, gestures, behavior modal, theme, env, and virtual list
 * demos.
 */
export default defineStore({
  initial: 'initialBrowserDemo',
  scope: 'app'
})
