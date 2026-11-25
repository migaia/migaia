/**
 * UI store: active inspector tab, canvas select/grid toggles, graph query,
 * iframe reload counter, active locale, live write/paint status, and pending write timestamp.
 */
import { defineStore } from '@migaia/part-host'
import type { IWriteStatus } from '../types.ts'

/** Active right-rail tab identifier. */
export type IStudioTab = 'inspect' | 'code' | 'data' | 'graph'

/** Shape of the studio UI store. */
export type IUiState = {
  readonly tab: IStudioTab
  readonly selectMode: boolean
  readonly showGrid: boolean
  readonly queryKind: string
  readonly queryId: string
  readonly frameKey: number
  readonly locale: 'en' | 'zh'
  readonly writeStatus: IWriteStatus
  readonly pendingWriteAt: number | undefined
}

/** Initial state of the UI store. */
export const initial: IUiState = {
  tab: 'inspect',
  selectMode: true,
  showGrid: true,
  queryKind: 'store',
  queryId: 'filters',
  frameKey: 0,
  locale: 'en',
  writeStatus: { phase: 'idle' },
  pendingWriteAt: undefined
}

export default defineStore({
  scope: 'app',
  initial: 'initial'
})
