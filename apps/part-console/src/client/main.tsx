/**
 * Minimal React root bootstrap for `apps/part-console`: mounts the metadata-generated `App`, keeps
 * `i18n` synced with `store_session`, and refreshes route-scoped reads on `popstate`.
 */
import { createRoot } from 'react-dom/client'
import { startDevAutoReload } from '../dev-reload.ts'
import { App } from '../generated/app.tsx'
import {
  i18n,
  read_catalog_audit,
  read_catalog_builds,
  read_catalog_me,
  read_catalog_projectMap,
  read_catalog_projects,
  read_catalog_workspaces,
  store_session
} from '../generated/wiring.ts'
import { CONSOLE_ROOT_ID } from '../text.ts'

/** Synchronizes `i18n` runtime locale with `store_session.get().locale`. */
function syncConsoleLocale(): void {
  i18n.setLocale(store_session.get().locale === 'en' ? 'en' : 'zh')
}

/** Clears transient page notices and refreshes route-scoped catalog reads on SPA navigation. */
function refreshScopedReadsOnNav(): void {
  store_session.setField('statusMessage', '')
  store_session.setField('errorMessage', '')
  if (typeof globalThis.location !== 'object') return
  if (!globalThis.location.pathname.startsWith('/t/')) return
  void read_catalog_me.refetch()
  void read_catalog_workspaces.refetch()
  void read_catalog_projects.refetch()
  void read_catalog_audit.refetch()
  void read_catalog_builds.refetch()
  void read_catalog_projectMap.refetch()
}

syncConsoleLocale()
store_session.subscribe(syncConsoleLocale)
globalThis.window?.addEventListener('popstate', refreshScopedReadsOnNav)
startDevAutoReload()

const container = document.getElementById(CONSOLE_ROOT_ID)
if (container !== null) createRoot(container).render(<App />)
