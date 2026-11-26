/**
 * Dev-only React Fast Refresh plugin helper (`@migaia/part-host/vite`): Wraps
 * `@vitejs/plugin-react` with `apply: 'serve'` so every project served through `partCodegen`
 * automatically preserves local React component state across HMR edits without changing production
 * builds.
 */
import react from '@vitejs/plugin-react'
import type { IVitePluginLike } from './plugin.ts'

/**
 * Returns `@vitejs/plugin-react` plugins scoped strictly to Vite's `serve` (dev) command.
 * Build-only plugins are omitted so production `vite build` output remains untouched.
 */
export function partReactRefresh(): readonly IVitePluginLike[] {
  /** Raw plugin or plugin list returned by `@vitejs/plugin-react`. */
  const raw: unknown = react()
  /** Normalized flat list of plugin objects. */
  const list = Array.isArray(raw) ? raw : [raw]
  /** Dev-only React Fast Refresh plugins applied only during `vite serve`. */
  const devOnly: IVitePluginLike[] = []
  for (const item of list) {
    if (item === null || typeof item !== 'object') continue
    const plugin = item as Record<string, unknown>
    if (plugin.apply === 'build') continue
    devOnly.push({ ...plugin, apply: 'serve' } as unknown as IVitePluginLike)
  }
  return devOnly
}
