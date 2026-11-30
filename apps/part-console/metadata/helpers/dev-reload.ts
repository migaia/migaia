/** Dev-mode live-reload watcher polling `/__dev/version` when `dev: true`. */
import { defineHelper } from '@migaia/part-host'

/** Polls `devVersionPath` in `--dev` mode and reloads the page when the dev server rebuilds. */
export function startDevAutoReload(configId: string, devVersionPath: string): void {
  if (typeof globalThis.document !== 'object') return
  const cfgEl = globalThis.document.getElementById(configId)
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
      const res = await globalThis.fetch(devVersionPath, { cache: 'no-store' })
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

export default defineHelper({})
