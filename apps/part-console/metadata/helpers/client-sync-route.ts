/** Route-change refetch & browser-side `/__part/health` coordinator for Console client sync. */
import { defineHelper } from '@migaia/part-host'
import { parseConsoleRoute } from './client-title.ts'
import { saveLastTenant } from './nav.ts'

type IReader = { readonly refetch: () => Promise<unknown> }
type IStore = { readonly get: () => Record<string, unknown>; readonly setField: (k: string, v: unknown) => void }
type IFetchers = {
  readonly orgSummary: (a: { readonly tenant: string }) => Promise<unknown>
  readonly materialCenter: (a: { readonly tenant: string; readonly workspace: string; readonly project: string }) => Promise<unknown>
  readonly projectIntegrations: (a: { readonly tenant: string; readonly workspace: string; readonly project: string }) => Promise<unknown>
  readonly platformIntegrations: () => Promise<unknown>
  readonly devSessions: (a: { readonly tenant: string; readonly workspace: string; readonly project: string }) => Promise<unknown>
}

/** Probes `<devOrigin>/__part/health` directly from the browser via CORS. */
async function probeLocalDevHealth(origin: string): Promise<boolean> {
  if (typeof globalThis.fetch !== 'function') return false
  try {
    const res = await globalThis.fetch(`${origin.replace(/\/+$/, '')}/__part/health`, { method: 'GET', mode: 'cors', signal: AbortSignal.timeout(1500) })
    return res.ok
  } catch {
    return false
  }
}

/** Syncs active SPA route coordinates into stores and triggers catalog refetches + local probe. */
export function runConsoleRouteSync(
  stores: { readonly session: IStore; readonly ui: IStore; readonly catalog: IStore },
  readers: Readonly<Record<string, IReader>>,
  fetchers: IFetchers,
  syncTitle: () => void
): void {
  stores.session.setField('statusMessage', '')
  stores.session.setField('errorMessage', '')
  stores.ui.setField('tenantQuery', '')
  if (typeof globalThis.location !== 'object') return
  const p = globalThis.location.pathname
  stores.catalog.setField('currentPath', p)
  const c = parseConsoleRoute(p)
  if (c.tenant !== '') { stores.session.setField('activeTenant', c.tenant); saveLastTenant(c.tenant) }
  stores.session.setField('activeWorkspace', c.workspace)
  stores.session.setField('activeProject', c.project)
  const np = new URLSearchParams(globalThis.location.search).get('node') ?? ''
  if (np !== '') stores.ui.setField('selectedNodeId', np)
  syncTitle()
  if (!p.startsWith('/t/') && p !== '/me' && p !== '/select-tenant') return
  void readers.me?.refetch()
  if (c.tenant !== '') {
    for (const k of ['workspaces', 'projects', 'audit', 'members', 'presets', 'governance']) void readers[k]?.refetch()
    void fetchers.orgSummary({ tenant: c.tenant }).then((s) => s !== null && stores.catalog.setField('orgSummary', s))
  }
  if (c.workspace !== '') void readers.materials?.refetch()
  if (c.project !== '') {
    void readers.builds?.refetch(); void readers.projectMap?.refetch()
    void fetchers.materialCenter(c).then((mc) => mc !== undefined && stores.catalog.setField('materialCenter', mc))
    void fetchers.projectIntegrations(c).then((pi) => pi !== undefined && stores.catalog.setField('projectIntegrations', pi))
    void fetchers.devSessions(c).then(async (ds) => {
      stores.catalog.setField('devSessions', ds)
      const mine = (ds as { readonly mine?: { readonly origin?: string; readonly [k: string]: unknown } } | null)?.mine
      if (typeof mine?.origin === 'string' && mine.origin !== '') {
        const reachable = await probeLocalDevHealth(mine.origin)
        stores.catalog.setField('devSessions', { ...(ds as Record<string, unknown>), mine: { ...mine, reachable } })
      }
    })
  } else stores.catalog.setField('devSessions', null)
  void fetchers.platformIntegrations().then((pl) => pl !== undefined && stores.catalog.setField('platformIntegrations', pl))
  if (p === '/me') void readers.outbox?.refetch()
}

export default defineHelper({})
