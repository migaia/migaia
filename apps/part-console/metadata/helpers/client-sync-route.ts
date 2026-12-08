/** Route-change coordinate sync and catalog refetch coordinator for Console client sync. */
import { defineHelper } from '@migaia/part-host'
import {
  refreshProjectScope,
  type IConsoleSyncFetchers,
  type IConsoleSyncReader,
  type IConsoleSyncStore
} from './client-sync-fetch.ts'
import { parseConsoleRoute } from './client-title.ts'
import { linkTokenOf, RESET_PAGE } from './link-token.ts'
import { navigateTo, saveLastTenant } from './nav.ts'

export type { IConsoleSyncFetchers, IConsoleSyncReader, IConsoleSyncStore }

/** Tenant-level catalog reader keys refreshed on tenant and platform routes. */
const TENANT_READER_KEYS: readonly string[] = [
  'workspaces',
  'projects',
  'shelvedProjects',
  'audit',
  'members',
  'presets',
  'governance'
]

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
  if (options?.preserveStatus !== true) {
    stores.session.setField('statusMessage', '')
  }
  stores.session.setField('errorMessage', '')
  stores.ui.setField('tenantQuery', '')
  if (typeof globalThis.location !== 'object') return
  const p = globalThis.location.pathname
  stores.catalog.setField('currentPath', p)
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
  if (coords.workspace !== '') void readers.materials?.refetch()
  if (coords.project !== '') {
    refreshProjectScope(coords, stores.catalog, readers, fetchers)
  } else {
    stores.catalog.setField('devSessions', null)
  }
  void fetchers
    .platformIntegrations()
    .then((pl) => pl !== undefined && stores.catalog.setField('platformIntegrations', pl))
  if (p === '/me') void readers.outbox?.refetch()
}

export default defineHelper({})
