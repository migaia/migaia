/**
 * Metadata client-sync bootstrap wiring `@migaia/part-plugin-dom` platform capabilities and route
 * sync.
 */
import { defineHelper, normalizeUiLocale } from '@migaia/part-host'
import { bindPresentationSync, syncDocumentTitle, type IThemeMode } from '@migaia/part-plugin-dom'
import {
  bindConsoleShortcuts,
  MapNodeSelectionSync,
  type ISubscribableSyncStore
} from './client-shortcuts.ts'
import {
  runConsoleRouteSync,
  type IConsoleSyncFetchers,
  type IConsoleSyncReader
} from './client-sync-route.ts'
import { resolveConsoleDocumentTitle } from './client-title.ts'
import { CONSOLE_NAVIGATE_EVENT } from './nav.ts'
import { CONSOLE_DEFAULT_LOCALE } from './preferences.ts'

/** Declarative boot hook context injected by `@migaia/part-plugin-react` generated `boot.ts`. */
export type IConsoleSyncWiring = {
  readonly i18n: { readonly setLocale: (l: string) => void }
  readonly stores: {
    readonly session: ISubscribableSyncStore
    readonly ui: ISubscribableSyncStore
    readonly catalog: ISubscribableSyncStore
  }
  /** Reads of each resource, by the resource that owns them. */
  readonly readers: Readonly<Record<string, Readonly<Record<string, IConsoleSyncReader>>>>
  readonly exports: IConsoleSyncFetchers & {
    readonly mapNode: (a: { readonly id: string }) => Promise<unknown>
  }
}

/** Reads the configured theme mode from `session` state with `'dark'` default. */
function readSessionTheme(session: ISubscribableSyncStore): IThemeMode {
  const raw = session.get().theme
  return raw === 'light' || raw === 'system' ? raw : 'dark'
}

/** Resolves the active localized `document.title` for the current pathname and catalog state. */
function resolveActiveTitle(wiring: IConsoleSyncWiring): string {
  const pathname = typeof globalThis.location === 'object' ? globalThis.location.pathname : '/'
  const locale = normalizeUiLocale(wiring.stores.session.get().locale, CONSOLE_DEFAULT_LOCALE)
  return resolveConsoleDocumentTitle(pathname, wiring.stores.catalog.get(), locale)
}

/** Boots Console client sync (presentation, document title, shortcuts, and route-driven refetches). */
export function startConsoleClientSync(wiring: IConsoleSyncWiring): void {
  bindPresentationSync({
    readLocale: () => normalizeUiLocale(wiring.stores.session.get().locale, CONSOLE_DEFAULT_LOCALE),
    readTheme: () => readSessionTheme(wiring.stores.session),
    subscribe: (fn) => wiring.stores.session.subscribe(fn),
    i18n: wiring.i18n
  })
  syncDocumentTitle({
    resolve: () => resolveActiveTitle(wiring),
    subscribe: [
      (fn) => wiring.stores.session.subscribe(fn),
      (fn) => wiring.stores.catalog.subscribe(fn)
    ],
    events: [CONSOLE_NAVIGATE_EVENT],
    watchNavigation: true,
    watchHead: true
  })
  bindConsoleShortcuts(wiring.stores.ui)
  new MapNodeSelectionSync(wiring.stores.ui, wiring.stores.catalog, wiring.exports.mapNode).start()
  /** Every read by name; names are unique across resources. */
  const readers: Readonly<Record<string, IConsoleSyncReader>> = Object.assign(
    {},
    ...Object.values(wiring.readers)
  )
  runConsoleRouteSync(wiring.stores, readers, wiring.exports)
  globalThis.window?.addEventListener('popstate', () => {
    runConsoleRouteSync(wiring.stores, readers, wiring.exports)
  })
  globalThis.window?.addEventListener(CONSOLE_NAVIGATE_EVENT, (ev) => {
    const detail = (ev as CustomEvent<{ readonly preserveStatus?: boolean } | null>).detail
    runConsoleRouteSync(wiring.stores, readers, wiring.exports, detail ?? undefined)
  })
}

export default defineHelper({})
