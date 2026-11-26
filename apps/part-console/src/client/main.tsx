/**
 * Minimal React root bootstrap for `apps/part-console`: mounts the metadata-generated `App` from
 * `../generated/app.tsx`, synchronizes `i18n` locale with `store_session`, and refreshes
 * route-scoped catalog reads on SPA navigation (`popstate`) so tenant/workspace/project switches
 * and post-login redirects always display live server data.
 */
import { createRoot } from 'react-dom/client'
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
  /** Active session locale (`zh` or `en`). */
  const next = store_session.get().locale === 'en' ? 'en' : 'zh'
  i18n.setLocale(next)
}

/** Refreshes route-scoped catalog reads whenever the SPA pathname changes into a tenant scope. */
function refreshScopedReadsOnNav(): void {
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

/** Mount container element rendered by the console HTML shell. */
const container = document.getElementById(CONSOLE_ROOT_ID)
if (container !== null) {
  createRoot(container).render(<App />)
}
