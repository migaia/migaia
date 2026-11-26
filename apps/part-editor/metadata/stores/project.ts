/**
 * Project store: holds the opened project id (`acme/orders-app`, `platform/studio`, etc.),
 * discovered project list, scanned `/__part/state`, selected node code snippet, and store-editor feedback.
 */
import { defineStore } from '@migaia/part-host'
import type { IProjectSummary, IState } from '../types.ts'

/** Shape of the studio project store. */
export type IProjectState = {
  readonly projectId: string
  readonly projects: readonly IProjectSummary[]
  readonly state: IState | undefined
  readonly codeData: { readonly metadata?: unknown; readonly code: string }
  readonly storeMsg: string
  readonly newStoreId: string
}

/** Initial state of the project store. */
export const initial: IProjectState = {
  projectId: 'acme/orders-app',
  projects: [],
  state: undefined,
  codeData: { metadata: undefined, code: '' },
  storeMsg: '',
  newStoreId: ''
}

export default defineStore({
  scope: 'app',
  initial: 'initial'
})
