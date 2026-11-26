/**
 * Dev-mode live-reload watcher for `apps/part-console`: polls `/__dev/version` when the console
 * HTML bootstrap carries `dev: true` and reloads the page on metadata/client rebuilds.
 */
import { CONSOLE_CONFIG_ID, DEV_VERSION_PATH } from './text.ts'

/** Polls `/__dev/version` in `--dev` mode and reloads the page when the dev server rebuilds. */
export function startDevAutoReload(): void {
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
