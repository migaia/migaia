import { defineStore } from '@migaia/part-host'

/** Initial state for Wave 2 shell demo page (boundary crash toggle, dialog result, i18n formatting). */
export const initialShellDemo = {
  shouldCrash: false,
  dialogLog: 'none',
  i18nSummary: ''
}

export default defineStore({ initial: 'initialShellDemo', scope: 'page' })
