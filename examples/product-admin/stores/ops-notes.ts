import { defineStore } from '@migaia/part-host'

/** Draft of the dashboard ops notes card: the text typed but not sent yet. */
export type IOpsNotesState = {
  readonly draft: string
}

/** Initial state: nothing typed. */
export const initialOpsNotes: IOpsNotesState = {
  draft: ''
}

/** App-scoped store holding the ops note draft between the input and the send button. */
export default defineStore({
  initial: 'initialOpsNotes',
  scope: 'app'
})
