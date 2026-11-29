import { defineStore } from '@migaia/part-host'

/** One item in the event-chain `patch` (`insert`/`move`) list demo. */
export type IChainPatchItem = {
  readonly id: string
  readonly label: string
}

/** State shape tracking event-chain control flow, D12 errors, and router-extra flags. */
export type IChainDemoState = {
  readonly branchInput: boolean
  readonly branchResult: string
  readonly resourceResult: unknown
  readonly resourceSummary: string
  readonly dialogResult: unknown
  readonly patchItems: readonly IChainPatchItem[]
  readonly caughtCode: string
  readonly staleResult: string
  readonly guardFlag: boolean
  readonly leaveDirty: boolean
  readonly actionResult: string
}

/** Deterministic initial state for `/chains` and `/guarded` demos. */
export const initialChainDemo: IChainDemoState = {
  branchInput: false,
  branchResult: 'idle',
  resourceResult: null,
  resourceSummary: 'idle',
  dialogResult: 'idle',
  patchItems: [
    { id: 'p-1', label: 'Alpha' },
    { id: 'p-2', label: 'Beta' }
  ],
  caughtCode: 'none',
  staleResult: 'idle',
  guardFlag: false,
  leaveDirty: false,
  actionResult: 'none'
}

/** App-scoped store shared by `/chains` control-flow steps and `/guarded` route guards/actions. */
export default defineStore({
  initial: 'initialChainDemo',
  scope: 'app'
})
