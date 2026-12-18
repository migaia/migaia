/** Start state of the creation pages, applied whenever one is entered. */
import { defineHelper } from '@migaia/part-host'
import type { IConsoleSyncStore } from './client-sync-fetch.ts'
import { INITIAL_ALIAS_ROWS } from './wizard-config.ts'

/** Addresses of the two creation pages: a new workspace and a new project. */
const CREATE_PAGE = /^\/t\/[^/]+(?:\/w\/[^/]+)?\/new$/

/**
 * State a creation page starts with. The page-scoped form store resets by itself; these fields live
 * in the app-wide store, so an abandoned wizard would otherwise reopen on its old step.
 */
const CREATE_PAGE_START = {
  createWsStep: 1,
  createProjStep: 1,
  wizardAdvancedOpen: false,
  advancedSlugOpen: false,
  slugTouched: false,
  wizardAliases: INITIAL_ALIAS_ROWS,
  wizardRegistries: [],
  wizardGitConfig: [],
  dialogScopeError: ''
} as const

/** Puts the wizard state back to its start when `path` enters a creation page from `from`. */
export function resetCreatePage(ui: IConsoleSyncStore, from: unknown, path: string): void {
  if (from === path || !CREATE_PAGE.test(path)) return
  // The keys are the fixed set above, not a growable input.
  for (const [key, value] of Object.entries(CREATE_PAGE_START)) ui.setField(key, value)
}

export default defineHelper({})
