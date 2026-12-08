/** Scoped catalog refetch and browser `/__part/health` probe helpers for Console client sync. */
import { defineHelper } from '@migaia/part-host'

/** Resource reader handle accepted by Console client route sync. */
export type IConsoleSyncReader = { readonly refetch: () => Promise<unknown> }

/** App-scoped store handle accepted by Console client route sync. */
export type IConsoleSyncStore = {
  readonly get: () => Record<string, unknown>
  readonly setField: (k: string, v: unknown) => void
  readonly subscribe?: (fn: () => void) => () => void
}

/** Auxiliary catalog fetchers accepted by Console client route sync. */
export type IConsoleSyncFetchers = {
  readonly orgSummary: (a: { readonly tenant: string }) => Promise<unknown>
  readonly materialCenter: (a: {
    readonly tenant: string
    readonly workspace: string
    readonly project: string
  }) => Promise<unknown>
  readonly projectIntegrations: (a: {
    readonly tenant: string
    readonly workspace: string
    readonly project: string
  }) => Promise<unknown>
  readonly platformIntegrations: () => Promise<unknown>
  readonly devSessions: (a: {
    readonly tenant: string
    readonly workspace: string
    readonly project: string
  }) => Promise<unknown>
}

/** Parsed tenant/workspace/project route coordinates. */
export type IConsoleRouteCoords = {
  readonly tenant: string
  readonly workspace: string
  readonly project: string
}

/** Probes `<devOrigin>/__part/health` directly from the browser via CORS. */
async function probeLocalDevHealth(origin: string): Promise<boolean> {
  if (typeof globalThis.fetch !== 'function') return false
  try {
    const res = await globalThis.fetch(`${origin.replace(/\/+$/, '')}/__part/health`, {
      method: 'GET',
      mode: 'cors',
      signal: AbortSignal.timeout(1500)
    })
    return res.ok
  } catch (error) {
    console.debug('part-console: local dev health probe unreachable', error)
    return false
  }
}

/** Refetches project-scoped resources and probes local dev-session reachability. */
export function refreshProjectScope(
  coords: IConsoleRouteCoords,
  catalogStore: IConsoleSyncStore,
  readers: Readonly<Record<string, IConsoleSyncReader>>,
  fetchers: IConsoleSyncFetchers
): void {
  void readers.builds?.refetch()
  void readers.assets?.refetch()
  void readers.history?.refetch()
  void readers.projectMap?.refetch()
  void fetchers
    .materialCenter(coords)
    .then((mc) => mc !== undefined && catalogStore.setField('materialCenter', mc))
  void fetchers
    .projectIntegrations(coords)
    .then((pi) => pi !== undefined && catalogStore.setField('projectIntegrations', pi))
  void fetchers.devSessions(coords).then(async (ds) => {
    catalogStore.setField('devSessions', ds)
    const mine = (
      ds as { readonly mine?: { readonly origin?: string; readonly [k: string]: unknown } } | null
    )?.mine
    if (typeof mine?.origin === 'string' && mine.origin !== '') {
      const reachable = await probeLocalDevHealth(mine.origin)
      catalogStore.setField('devSessions', {
        ...(ds as Record<string, unknown>),
        mine: { ...mine, reachable }
      })
    }
  })
}

export default defineHelper({})
