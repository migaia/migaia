/**
 * Forces eager ESM initialization of `@migaia/part-plugin-router/runtime` (`context.js` +
 * `extras.js`) before `src/generated/app.tsx` calls
 * `routePrefetchRegistry.registerRoutes(ROUTES)`.
 *
 * Without this eager anchor, when every generated page importing `router:link` is code-split via
 * `() => import('./pages/...')`, Bun's bundler wraps `extras.js` in a lazy `__esm(...)` factory
 * that only runs inside the lazy page chunks, leaving `routePrefetchRegistry` undefined at boot.
 */
import { RouterBridgeContext, routePrefetchRegistry } from '@migaia/part-plugin-router/runtime'

/** Non-trivially evaluated flag ensuring Bun emits `init_context()` / `init_extras()` eagerly. */
export const ROUTER_RUNTIME_READY =
  RouterBridgeContext !== undefined && typeof routePrefetchRegistry?.registerRoutes === 'function'
