/** Route-change coordinate sync and catalog refetch coordinator for Console client sync. */
import { defineHelper } from '@migaia/part-host'
import {
  checkWorkspace,
  refreshProjectScope,
  type IConsoleSyncFetchers,
  type IConsoleSyncReader,
  type IConsoleSyncStore
} from './client-sync-fetch.ts'
import { parseConsoleRoute } from './client-title.ts'
import { resetCreatePage } from './create-page-reset.ts'
import { linkTokenOf, RESET_PAGE } from './link-token.ts'
import { navigateTo, saveLastTenant } from './nav.ts'
import { PROFILE_READER_KEYS, TENANT_READER_KEYS } from './reader-keys.ts'

export type { IConsoleSyncFetchers, IConsoleSyncReader, IConsoleSyncStore }

/** Session fields (a fixed set of two) holding the outcome of the last action: toast and banner. */
const OUTCOME_KEYS = ['statusMessage', 'errorMessage'] as const

/** Pages that edit policies: an organization's or a workspace's materials. */
const GOVERNANCE_PAGE = /\/governance$/

/** Dialog error fields (a fixed set of three) a page change clears. */
const DIALOG_ERROR_KEYS = ['dialogError', 'dialogNameError', 'dialogSlugError'] as const

/** Syncs active SPA route coordinates into stores and triggers scoped catalog refetches. */
export function runConsoleRouteSync(
  stores: {
    readonly session: IConsoleSyncStore
    readonly ui: IConsoleSyncStore
    readonly catalog: IConsoleSyncStore
  },
  readers: Readonly<Record<string, IConsoleSyncReader>>,
  fetchers: IConsoleSyncFetchers,
  options?: { readonly preserveStatus?: boolean }
): void {
  // A navigation that carries an action outcome (`preserveStatus`) keeps both its success and its
  // failure; the action itself wrote both fields, so nothing stale survives.
  if (options?.preserveStatus !== true)
    for (const key of OUTCOME_KEYS) stores.session.setField(key, '')
  stores.ui.setField('tenantQuery', '')
  // A new page shows no leftover refusal of a dialog closed on the previous one.
  for (const key of DIALOG_ERROR_KEYS) stores.ui.setField(key, '')
  if (typeof globalThis.location !== 'object') return
  const p = globalThis.location.pathname
  resetCreatePage(stores.ui, stores.catalog.get().currentPath, p)
  stores.catalog.setField('currentPath', p)
  stores.catalog.setField('missingWorkspace', '')
  /** Token of a mailed link, filled in for the user. */
  const link = linkTokenOf(p)
  if (link !== undefined) {
    stores.session.setField(link.field, link.token)
    // The reset form lives on its own page; the invitation page answers its link route itself.
    if (link.field === 'resetToken') navigateTo(RESET_PAGE)
    return
  }
  const coords = parseConsoleRoute(p)
  if (coords.tenant !== '') {
    stores.session.setField('activeTenant', coords.tenant)
    saveLastTenant(coords.tenant)
  }
  stores.session.setField('activeWorkspace', coords.workspace)
  stores.session.setField('activeProject', coords.project)
  const np = new URLSearchParams(globalThis.location.search).get('node') ?? ''
  if (np !== '') stores.ui.setField('selectedNodeId', np)
  if (!p.startsWith('/t/') && p !== '/me' && p !== '/select-tenant' && !p.startsWith('/platform')) {
    return
  }
  void readers.me?.refetch()
  const activeTenant =
    coords.tenant !== '' ? coords.tenant : String(stores.session.get().activeTenant ?? '')
  if (coords.tenant !== '' || (p.startsWith('/platform') && activeTenant !== '')) {
    for (const k of TENANT_READER_KEYS) void readers[k]?.refetch()
    void fetchers
      .orgSummary({ tenant: activeTenant })
      .then((s) => s !== null && stores.catalog.setField('orgSummary', s))
  }
  // Only the presets page and the create pages name plugins, so other pages do not ask for them.
  if (/\/(?:presets|new)$/.test(p)) void readers.presetPlugins?.refetch()
  if (GOVERNANCE_PAGE.test(p)) void readers.policyOptions?.refetch()
  if (coords.workspace !== '') {
    void checkWorkspace(coords, p, stores.catalog, fetchers)
    void readers.materials?.refetch()
    void readers.monorepoFiles?.refetch()
  }
  if (coords.project !== '') {
    refreshProjectScope(coords, stores.catalog, readers, fetchers)
  } else {
    stores.catalog.setField('devSessions', null)
  }
  void fetchers
    .platformIntegrations()
    .then((pl) => pl !== undefined && stores.catalog.setField('platformIntegrations', pl))
  if (p === '/me') for (const k of PROFILE_READER_KEYS) void readers[k]?.refetch()
}

export default defineHelper({})
