import { defineStore } from '@migaia/part-host'

/** Upload demo UI state tracking completion and abort status messages. */
export default defineStore({ initial: 'initial', scope: 'page' })

/** Initial upload demo status message. */
export const initial = {
  phase: 'idle' as 'idle' | 'uploading' | 'done' | 'aborted' | 'error',
  summary: 'Idle (5 MB binary payload ready)'
}
