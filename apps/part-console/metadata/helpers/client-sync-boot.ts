/** Metadata client-sync bootstrap wiring catalog mirrors, presentation, title, and shortcuts. */
import { defineHelper } from '@migaia/part-host'
import { runConsoleRouteSync } from './client-sync-route.ts'
import { resolveConsoleDocumentTitle } from './client-title.ts'
import { applyThemeMode, type ConsoleThemeMode } from './preferences.ts'

type IReader = { readonly get: () => { readonly data?: unknown; readonly status?: string }; readonly subscribe: (fn: () => void) => () => void; readonly refetch: () => Promise<unknown> }
type IStore = { readonly get: () => Record<string, unknown>; readonly setField: (k: string, v: unknown) => void; readonly subscribe: (fn: () => void) => () => void }

/** Wiring handles injected from thin `src/client/main.tsx` bootstrap. */
export type IConsoleSyncWiring = {
  readonly i18n: { readonly setLocale: (l: string) => void }
  readonly session: IStore
  readonly ui: IStore
  readonly catalog: IStore
  readonly readers: Readonly<Record<string, IReader>>
  readonly fetchers: {
    readonly orgSummary: (a: { readonly tenant: string }) => Promise<unknown>
    readonly materialCenter: (a: { readonly tenant: string; readonly workspace: string; readonly project: string }) => Promise<unknown>
    readonly projectIntegrations: (a: { readonly tenant: string; readonly workspace: string; readonly project: string }) => Promise<unknown>
    readonly platformIntegrations: () => Promise<unknown>
    readonly devSessions: (a: { readonly tenant: string; readonly workspace: string; readonly project: string }) => Promise<unknown>
    readonly mapNode: (a: { readonly id: string }) => Promise<unknown>
  }
}

/** Mirrors one resource read into `catalog` without wiping state on errors. */
function mirrorRead(catalog: IStore, reader: IReader, field: string, statusField?: string): void {
  const apply = () => {
    const snap = reader.get()
    if (snap.data !== undefined && (typeof snap.data !== 'object' || snap.data === null || (snap.data as { ok?: unknown }).ok !== false)) catalog.setField(field, snap.data)
    if (statusField && snap.status !== undefined) catalog.setField(statusField, snap.status)
  }
  apply()
  reader.subscribe(apply)
}

/** Boots Console client sync (mirrors, theme/locale, document title, shortcuts, route sync). */
export function startConsoleClientSync(w: IConsoleSyncWiring): void {
  const specs: readonly (readonly [string, string, string?])[] = [
    ['me', 'me'], ['workspaces', 'workspaces'], ['projects', 'projects'], ['members', 'members', 'membersStatus'],
    ['presets', 'presets', 'presetsStatus'], ['governance', 'governance'], ['materials', 'materials', 'materialsStatus'],
    ['builds', 'builds', 'buildsStatus'], ['outbox', 'outbox', 'outboxStatus'], ['audit', 'audit', 'auditStatus'], ['projectMap', 'projectMap']
  ]
  for (const [rk, f, sf] of specs) if (w.readers[rk]) mirrorRead(w.catalog, w.readers[rk], f, sf)
  let lastLocale = ''
  let lastTheme = ''
  let lastNodeId = ''
  const syncTitle = () => {
    if (typeof globalThis.document !== 'object' || typeof globalThis.location !== 'object') return
    const next = resolveConsoleDocumentTitle(globalThis.location.pathname, w.catalog.get(), w.session.get().locale === 'en' ? 'en' : 'zh')
    if (globalThis.document.title !== next) globalThis.document.title = next
  }
  const syncPres = () => {
    const s = w.session.get()
    const loc = s.locale === 'en' ? 'en' : 'zh'
    if (loc !== lastLocale) { lastLocale = loc; w.i18n.setLocale(loc) }
    const mode = (s.theme === 'light' || s.theme === 'system' ? s.theme : 'dark') as ConsoleThemeMode
    const cur = typeof globalThis.document === 'object' ? globalThis.document.documentElement.dataset.theme : ''
    if (mode !== lastTheme || !cur) { lastTheme = mode; applyThemeMode(mode) }
    syncTitle()
  }
  const syncRoute = () => runConsoleRouteSync(w, w.readers, w.fetchers, syncTitle)
  syncPres(); w.session.subscribe(syncPres); w.catalog.subscribe(syncTitle)
  w.ui.subscribe(() => {
    const id = String(w.ui.get().selectedNodeId ?? '')
    if (id === lastNodeId) return
    lastNodeId = id
    if (id === '') { w.catalog.setField('nodeDetail', null); return }
    void w.fetchers.mapNode({ id }).then((d) => String(w.ui.get().selectedNodeId ?? '') === id && w.catalog.setField('nodeDetail', d ?? null))
  })
  syncRoute()
  if (typeof globalThis.document === 'object' && typeof MutationObserver === 'function' && globalThis.document.head) {
    new MutationObserver(syncTitle).observe(globalThis.document.head, { childList: true, subtree: true, characterData: true })
  }
  globalThis.window?.addEventListener('popstate', syncRoute)
  globalThis.window?.addEventListener('keydown', (e: KeyboardEvent) => {
    if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); w.ui.setField('paletteQuery', ''); w.ui.setField('paletteOpen', !w.ui.get().paletteOpen) }
    else if (e.key === 'Escape') { w.ui.setField('menuOpen', false); w.ui.setField('tenantMenuOpen', false); w.ui.setField('paletteOpen', false) }
    else if (e.key === 'F6' && typeof globalThis.document === 'object') { e.preventDefault(); globalThis.document.querySelector<HTMLElement>('main')?.focus() }
  })
}

export default defineHelper({})
