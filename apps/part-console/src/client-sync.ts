/**
 * Client runtime bridge syncing catalog reads, SPA route coordinates, theme/locale, and global
 * keyboard shortcuts.
 */
import { applyThemeMode, type ConsoleThemeMode } from '../metadata/helpers/preferences.ts'
import {
  fetchMapNode,
  fetchMaterialCenter,
  fetchPlatformIntegrations,
  fetchProjectIntegrations
} from '../metadata/resources/catalog.ts'
import {
  i18n,
  read_catalog_audit,
  read_catalog_builds,
  read_catalog_materials,
  read_catalog_me,
  read_catalog_members,
  read_catalog_outbox,
  read_catalog_presets,
  read_catalog_projectMap,
  read_catalog_projects,
  read_catalog_workspaces,
  store_catalog,
  store_session,
  store_ui
} from './generated/wiring.ts'

/** Extracts tenant/workspace/project route coordinates from `window.location.pathname`. */
function parseRoute(pathname: string): {
  readonly tenant: string
  readonly workspace: string
  readonly project: string
} {
  const m = /^\/t\/([^/]+)(?:\/w\/([^/]+)(?:\/p\/([^/]+))?)?/.exec(pathname)
  return {
    tenant: m?.[1] ? decodeURIComponent(m[1]) : '',
    workspace: m?.[2] ? decodeURIComponent(m[2]) : '',
    project: m?.[3] ? decodeURIComponent(m[3]) : ''
  }
}

/** Syncs `i18n` locale and document `data-theme` from `store_session`. */
function syncSessionPresentation(): void {
  const s = store_session.get()
  i18n.setLocale(s.locale === 'en' ? 'en' : 'zh')
  const mode = (s.theme === 'light' || s.theme === 'system' ? s.theme : 'dark') as ConsoleThemeMode
  applyThemeMode(mode)
}

/** Syncs current SPA pathname and route coordinates into `store_catalog` and `store_session`. */
function syncRouteAndRefetch(): void {
  store_session.setField('statusMessage', '')
  store_session.setField('errorMessage', '')
  if (typeof globalThis.location !== 'object') return
  const pathname = globalThis.location.pathname
  store_catalog.setField('currentPath', pathname)
  const coords = parseRoute(pathname)
  if (coords.tenant !== '') store_session.setField('activeTenant', coords.tenant)
  store_session.setField('activeWorkspace', coords.workspace)
  store_session.setField('activeProject', coords.project)
  if (!pathname.startsWith('/t/') && pathname !== '/me') return
  void read_catalog_me.refetch()
  if (coords.tenant !== '') {
    void read_catalog_workspaces.refetch()
    void read_catalog_projects.refetch()
    void read_catalog_audit.refetch()
    void read_catalog_members.refetch()
    void read_catalog_presets.refetch()
  }
  if (coords.workspace !== '') void read_catalog_materials.refetch()
  if (coords.project !== '') {
    void read_catalog_builds.refetch()
    void read_catalog_projectMap.refetch()
    void fetchMaterialCenter(coords).then((mc) => {
      if (mc !== undefined) store_catalog.setField('materialCenter', mc)
    })
    void fetchProjectIntegrations(coords).then((pi) => {
      if (pi !== undefined) store_catalog.setField('projectIntegrations', pi)
    })
  }
  void fetchPlatformIntegrations().then((plat) => {
    if (plat !== undefined) store_catalog.setField('platformIntegrations', plat)
  })
  if (pathname === '/me') void read_catalog_outbox.refetch()
}

/** Handles global console keyboard shortcuts (`Cmd/Ctrl+K`, `Escape`, `F6`). */
function onGlobalKeyDown(event: KeyboardEvent): void {
  if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k') {
    event.preventDefault()
    store_ui.setField('paletteQuery', '')
    store_ui.setField('paletteOpen', !store_ui.get().paletteOpen)
    return
  }
  if (event.key === 'Escape') {
    store_ui.setField('menuOpen', false)
    store_ui.setField('tenantMenuOpen', false)
    store_ui.setField('paletteOpen', false)
    return
  }
  if (event.key === 'F6' && typeof globalThis.document === 'object') {
    event.preventDefault()
    const main = globalThis.document.querySelector<HTMLElement>('main')
    main?.focus()
  }
}

/** Last fetched 3D map node id to avoid redundant detail requests. */
let lastFetchedNodeId = ''

/** Fetches `GET .../map/node?id=...` whenever `store_ui.selectedNodeId` changes. */
function syncSelectedNodeDetail(): void {
  const selectedId = String(store_ui.get().selectedNodeId ?? '')
  if (selectedId === lastFetchedNodeId) return
  lastFetchedNodeId = selectedId
  if (selectedId === '') {
    store_catalog.setField('nodeDetail', null)
    return
  }
  void fetchMapNode({ id: selectedId }).then((detail) => {
    if (String(store_ui.get().selectedNodeId ?? '') === selectedId) {
      store_catalog.setField('nodeDetail', detail ?? null)
    }
  })
}

/** Minimal reader shape accepted by `mirrorCatalogRead`. */
type ICatalogReader = {
  readonly get: () => { readonly data?: unknown; readonly status?: string }
  readonly subscribe: (fn: () => void) => () => void
}

/** Subscribes one resource read into `store_catalog` so derives stay reactive. */
function mirrorCatalogRead(reader: ICatalogReader, field: string, statusField?: string): void {
  const snap0 = reader.get()
  if (snap0.data !== undefined) store_catalog.setField(field, snap0.data)
  if (statusField !== undefined && snap0.status !== undefined) {
    store_catalog.setField(statusField, snap0.status)
  }
  reader.subscribe(() => {
    const snap = reader.get()
    if (snap.data !== undefined) store_catalog.setField(field, snap.data)
    if (statusField !== undefined && snap.status !== undefined) {
      store_catalog.setField(statusField, snap.status)
    }
  })
}

/** Wires all resource mirrors, route listeners, and presentation effects once on client boot. */
export function startConsoleClientSync(): void {
  mirrorCatalogRead(read_catalog_me, 'me')
  mirrorCatalogRead(read_catalog_workspaces, 'workspaces')
  mirrorCatalogRead(read_catalog_projects, 'projects')
  mirrorCatalogRead(read_catalog_members, 'members', 'membersStatus')
  mirrorCatalogRead(read_catalog_presets, 'presets', 'presetsStatus')
  mirrorCatalogRead(read_catalog_materials, 'materials', 'materialsStatus')
  mirrorCatalogRead(read_catalog_builds, 'builds', 'buildsStatus')
  mirrorCatalogRead(read_catalog_outbox, 'outbox', 'outboxStatus')
  mirrorCatalogRead(read_catalog_audit, 'audit', 'auditStatus')
  mirrorCatalogRead(read_catalog_projectMap, 'projectMap')

  syncSessionPresentation()
  store_session.subscribe(syncSessionPresentation)
  store_ui.subscribe(syncSelectedNodeDetail)
  syncRouteAndRefetch()

  globalThis.window?.addEventListener('popstate', syncRouteAndRefetch)
  globalThis.window?.addEventListener('keydown', onGlobalKeyDown)
}
