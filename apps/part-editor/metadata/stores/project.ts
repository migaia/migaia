/**
 * Project store: holds the opened project id (`acme/orders-app`, `platform/studio`, etc.),
 * discovered project list, scanned `/__part/state`, selected node code snippet, and store-editor
 * feedback.
 */
import { defineStore } from '@migaia/part-host'
import type { IProjectSummary, IState } from '../types.ts'
import type { IProjectIntegrationItem } from '../types-ext.ts'

/** Shape of the studio project store. */
export type IProjectState = {
  readonly projectId: string
  readonly projects: readonly IProjectSummary[]
  readonly state: IState | undefined
  /** Selected node snippet; `path` names the source file when the server reports it. */
  readonly codeData: { readonly metadata?: unknown; readonly code: string; readonly path?: string }
  readonly storeMsg: string
  readonly newStoreId: string
  readonly integrations: readonly IProjectIntegrationItem[]
  readonly derivedPackageJson: Record<string, unknown> | null
  readonly integrationsError: string
}

/** Initial state of the project store. */
export const initial: IProjectState = {
  projectId: '',
  projects: [],
  state: undefined,
  codeData: { metadata: undefined, code: '' },
  storeMsg: '',
  newStoreId: '',
  integrations: [],
  derivedPackageJson: null,
  integrationsError: ''
}

export default defineStore({
  scope: 'app',
  initial: 'initial'
})
