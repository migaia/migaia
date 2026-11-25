import { defineStore } from '@migaia/part-host'

/** Transient New-Product dialog state backed by native Jotai (`emit: 'jotai'`). */
export type IDialogState = {
  readonly open: boolean
  readonly engine: 'rhf' | 'builtin'
  readonly lastSubmitted: string
}

/** Initial closed dialog state defaulting to the RHF + Zod engine. */
export const initialDialogState: IDialogState = {
  open: false,
  engine: 'rhf',
  lastSubmitted: ''
}

/** Pluggable Jotai atom store (`emit: 'jotai'`) holding transient New-Product dialog state. */
export default defineStore({
  initial: 'initialDialogState',
  emit: 'zustand',
  scope: 'app'
})
