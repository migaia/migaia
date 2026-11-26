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
import { CONSOLE_CONFIG_ID, CONSOLE_ROOT_ID, DEV_VERSION_PATH } from '../text.ts'

/** Synchronizes `i18n` runtime locale with `store_session.get().locale`. */
function syncConsoleLocale(): void {
  /** Active session locale (`zh` or `en`). */
  const next = store_session.get().locale === 'en' ? 'en' : 'zh'
  i18n.setLocale(next)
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

/** Polls `/__dev/version` in `--dev` mode and reloads the page when the dev server rebuilds. */
function startDevAutoReload(): void {
  if (typeof globalThis.document !== 'object') return
  const cfgEl = globalThis.document.getElementById(CONSOLE_CONFIG_ID)
  if (cfgEl === null) return
  let isDev = false
  try {
    isDev = (JSON.parse(cfgEl.textContent ?? '{}') as { readonly dev?: boolean }).dev === true
  } catch {
    return
  }
  if (!isDev) return
  let knownVersion: number | undefined
  globalThis.window?.setInterval(async () => {
    try {
      const res = await globalThis.fetch(DEV_VERSION_PATH, { cache: 'no-store' })
      if (!res.ok) return
      const body = (await res.json()) as { readonly version?: number }
      if (typeof body.version !== 'number') return
      if (knownVersion === undefined) knownVersion = body.version
      else if (body.version !== knownVersion) globalThis.window.location.reload()
    } catch {
      /* ignore transient dev server restarts */
    }
  }, 2000)
}

syncConsoleLocale()
store_session.subscribe(syncConsoleLocale)
globalThis.window?.addEventListener('popstate', refreshScopedReadsOnNav)
startDevAutoReload()

/** Mount container element rendered by the console HTML shell. */
const container = document.getElementById(CONSOLE_ROOT_ID)
if (container !== null) {
  createRoot(container).render(<App />)
}
