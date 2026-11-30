/**
 * Client runtime bridge syncing catalog reads, SPA route coordinates, theme/locale, and global
 * keyboard shortcuts.
 */
import { saveLastTenant } from '../metadata/helpers/nav.ts'
import { applyThemeMode, type ConsoleThemeMode } from '../metadata/helpers/preferences.ts'
import {
  fetchDevSessions,
  fetchMapNode,
  fetchMaterialCenter,
  fetchOrgSummary,
  fetchPlatformIntegrations,
  fetchProjectIntegrations
} from '../metadata/resources/catalog.ts'
import {
  i18n,
  read_catalog_audit,
  read_catalog_builds,
  read_catalog_governance,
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

/** Last applied locale so unrelated `store_session` field writes do not churn `i18n`. */
let lastAppliedLocale = ''

/** Last applied theme mode so unrelated `store_session` field writes do not clobber `data-theme`. */
let lastAppliedTheme = ''

/** Syncs `i18n` locale and document `data-theme` from `store_session` only when they change. */
function syncSessionPresentation(): void {
  const s = store_session.get()
  const nextLocale = s.locale === 'en' ? 'en' : 'zh'
  if (nextLocale !== lastAppliedLocale) {
    lastAppliedLocale = nextLocale
    i18n.setLocale(nextLocale)
  }
  const mode = (s.theme === 'light' || s.theme === 'system' ? s.theme : 'dark') as ConsoleThemeMode
  const currentDomTheme =
    typeof globalThis.document === 'object' ? globalThis.document.documentElement.dataset.theme : ''
  if (mode !== lastAppliedTheme || currentDomTheme === '' || currentDomTheme === undefined) {
    lastAppliedTheme = mode
    applyThemeMode(mode)
  }
}

/** Resolves a human-readable tab subject from `store_catalog` and active route pathname. */
function resolveDocumentSubject(
  coords: { readonly tenant: string; readonly workspace: string; readonly project: string },
  pathname: string,
  locale: 'zh' | 'en'
): string {
  const c = store_catalog.get()
  const isEn = locale === 'en'
  if (pathname.endsWith('/materials') || pathname.endsWith('/governance')) {
    return isEn ? 'Material Center' : '物料中心'
  }
  if (pathname.endsWith('/builds')) return isEn ? 'Builds' : '构建'
  if (pathname.endsWith('/history')) return isEn ? 'History' : '历史版本'
  if (pathname.endsWith('/data')) return isEn ? 'Data' : '数据'
  if (pathname.endsWith('/assets')) return isEn ? 'Assets' : '资源'
  if (pathname.endsWith('/audit')) return isEn ? 'Audit Log' : '审计日志'
  if (pathname.endsWith('/members')) return isEn ? 'Members & Tokens' : '成员与令牌'
  if (pathname.endsWith('/presets')) return isEn ? 'Presets' : '预设'
  if (pathname.endsWith('/settings')) return isEn ? 'Organization Settings' : '组织设置'
  if (pathname === '/login') return isEn ? 'Sign in' : '登录'
  if (pathname === '/signup') return isEn ? 'Create account' : '注册'
  if (pathname === '/forgot-reset') return isEn ? 'Reset password' : '找回密码'
  if (pathname === '/select-tenant') return isEn ? 'Select organization' : '选择组织'
  if (pathname === '/me') return isEn ? 'Profile' : '个人中心'
  if (pathname === '/dev/gallery') return isEn ? 'Component Gallery' : '组件画廊'
  if (pathname.startsWith('/invite')) return isEn ? 'Accept invitation' : '接受邀请'
  if (coords.project !== '') {
    const projs = Array.isArray(c.projects)
      ? (c.projects as readonly Record<string, unknown>[])
      : []
    const found = projs.find((p) => p.id === coords.project)
    return typeof found?.title === 'string' && found.title.trim() !== ''
      ? found.title.trim()
      : coords.project
  }
  if (coords.workspace !== '') {
    const ws = Array.isArray(c.workspaces)
      ? (c.workspaces as readonly Record<string, unknown>[])
      : []
    const found = ws.find((w) => w.id === coords.workspace)
    return typeof found?.title === 'string' && found.title.trim() !== ''
      ? found.title.trim()
      : coords.workspace
  }
  if (coords.tenant !== '') {
    const me = c.me as
      | ({ readonly output?: Record<string, unknown> } & Record<string, unknown>)
      | undefined
    const tenants = (me?.output?.tenants ?? me?.tenants ?? []) as readonly Record<string, unknown>[]
    const found = tenants.find((t) => t.id === coords.tenant)
    if (typeof found?.name === 'string' && found.name.trim() !== '') return found.name.trim()
    return isEn ? 'Organization' : '组织概览'
  }
  if (pathname !== '/' && pathname !== '') return isEn ? 'Page not found' : '页面未找到'
  return ''
}

/** Syncs browser tab title to `<Human Name> · 天枢` (or `Tianshu` in EN). */
function syncDocumentTitle(coords?: {
  readonly tenant: string
  readonly workspace: string
  readonly project: string
}): void {
  if (typeof globalThis.document !== 'object' || typeof globalThis.location !== 'object') return
  const pathname = globalThis.location.pathname
  const resolvedCoords = coords ?? parseRoute(pathname)
  const locale: 'zh' | 'en' = store_session.get().locale === 'en' ? 'en' : 'zh'
  const brand = locale === 'en' ? 'Tianshu' : '天枢'
  const subject = resolveDocumentSubject(resolvedCoords, pathname, locale)
  const expected = subject !== '' ? `${subject} · ${brand}` : brand
  if (globalThis.document.title !== expected) globalThis.document.title = expected
}

/**
 * Keeps `document.title` aligned with localized `<Human Name> · 天枢/Tianshu` after page head
 * effects.
 */
function observeDocumentTitle(): void {
  if (typeof globalThis.document !== 'object' || typeof MutationObserver !== 'function') return
  const head = globalThis.document.head
  if (!head) return
  const obs = new MutationObserver(() => syncDocumentTitle())
  obs.observe(head, { childList: true, subtree: true, characterData: true })
}

/** Probes `<devOrigin>/__part/health` directly from the browser for local dev session liveness. */
async function probeLocalDevHealth(origin: string): Promise<boolean> {
  if (typeof globalThis.fetch !== 'function') return false
  try {
    const base = origin.replace(/\/+$/, '')
    const res = await globalThis.fetch(`${base}/__part/health`, {
      method: 'GET',
      mode: 'cors',
      signal: AbortSignal.timeout(1500)
    })
    return res.ok
  } catch {
    return false
  }
}

/** Syncs current SPA pathname and route coordinates into `store_catalog` and `store_session`. */
function syncRouteAndRefetch(): void {
  store_session.setField('statusMessage', '')
  store_session.setField('errorMessage', '')
  store_ui.setField('tenantQuery', '')
  if (typeof globalThis.location !== 'object') return
  const pathname = globalThis.location.pathname
  store_catalog.setField('currentPath', pathname)
  const coords = parseRoute(pathname)
  if (coords.tenant !== '') {
    store_session.setField('activeTenant', coords.tenant)
    saveLastTenant(coords.tenant)
  }
  store_session.setField('activeWorkspace', coords.workspace)
  store_session.setField('activeProject', coords.project)
  const nodeParam = new URLSearchParams(globalThis.location.search).get('node') ?? ''
  if (nodeParam !== '') store_ui.setField('selectedNodeId', nodeParam)
  syncDocumentTitle(coords)
  if (!pathname.startsWith('/t/') && pathname !== '/me' && pathname !== '/select-tenant') return
  void read_catalog_me.refetch()
  if (coords.tenant !== '') {
    void read_catalog_workspaces.refetch()
    void read_catalog_projects.refetch()
    void read_catalog_audit.refetch()
    void read_catalog_members.refetch()
    void read_catalog_presets.refetch()
    void read_catalog_governance.refetch()
    void fetchOrgSummary({ tenant: coords.tenant }).then((summary) => {
      if (summary !== null) store_catalog.setField('orgSummary', summary)
    })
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
    void fetchDevSessions(coords).then(async (ds) => {
      store_catalog.setField('devSessions', ds)
      const mine = (
        ds as { readonly mine?: { readonly origin?: string; readonly [k: string]: unknown } } | null
      )?.mine
      if (typeof mine?.origin === 'string' && mine.origin !== '') {
        const reachable = await probeLocalDevHealth(mine.origin)
        store_catalog.setField('devSessions', {
          ...(ds as Record<string, unknown>),
          mine: { ...mine, reachable }
        })
      }
    })
  } else {
    store_catalog.setField('devSessions', null)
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

/** Returns true when a catalog read payload succeeded and is safe to mirror into `store_catalog`. */
function isOkCatalogPayload(data: unknown): boolean {
  return (
    data !== undefined &&
    (typeof data !== 'object' || data === null || (data as { ok?: unknown }).ok !== false)
  )
}

/**
 * Subscribes one resource read into `store_catalog` so derives stay reactive without wiping data on
 * errors.
 */
function mirrorCatalogRead(reader: ICatalogReader, field: string, statusField?: string): void {
  const snap0 = reader.get()
  if (isOkCatalogPayload(snap0.data)) store_catalog.setField(field, snap0.data)
  if (statusField !== undefined && snap0.status !== undefined) {
    store_catalog.setField(statusField, snap0.status)
  }
  reader.subscribe(() => {
    const snap = reader.get()
    if (isOkCatalogPayload(snap.data)) store_catalog.setField(field, snap.data)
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
  mirrorCatalogRead(read_catalog_governance, 'governance')
  mirrorCatalogRead(read_catalog_materials, 'materials', 'materialsStatus')
  mirrorCatalogRead(read_catalog_builds, 'builds', 'buildsStatus')
  mirrorCatalogRead(read_catalog_outbox, 'outbox', 'outboxStatus')
  mirrorCatalogRead(read_catalog_audit, 'audit', 'auditStatus')
  mirrorCatalogRead(read_catalog_projectMap, 'projectMap')

  syncSessionPresentation()
  store_session.subscribe(() => {
    syncSessionPresentation()
    syncDocumentTitle()
  })
  store_catalog.subscribe(() => {
    syncDocumentTitle()
  })
  store_ui.subscribe(syncSelectedNodeDetail)
  syncRouteAndRefetch()
  observeDocumentTitle()

  globalThis.window?.addEventListener('popstate', syncRouteAndRefetch)
  globalThis.window?.addEventListener('keydown', onGlobalKeyDown)
}
