import { defineStore } from '@migaia/part-host'

/**
 * Shared state backing Wave 3 pluggable context demos, async derive query, HTTP trace, and dialog
 * status.
 */
export type ICtxDemoState = {
  readonly currency: string
  readonly locale: string
  readonly theme: string
  readonly density: string
  readonly lookupQuery: string
  readonly httpLog: string
  readonly dialogStatus: string
}

/** Initial state for the Wave 3 context and `/data` demo controls. */
export const initialCtxDemo: ICtxDemoState = {
  currency: 'USD',
  locale: 'en-US',
  theme: 'light',
  density: 'compact',
  lookupQuery: 'alpha',
  httpLog: 'idle',
  dialogStatus: 'none'
}

/** App-scoped store backing D11 pluggable contexts and `/data` interactive controls. */
export default defineStore({ initial: 'initialCtxDemo', scope: 'app' })
