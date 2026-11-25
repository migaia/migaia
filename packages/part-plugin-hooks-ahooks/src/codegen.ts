/**
 * `@migaia/part-plugin-hooks-ahooks/codegen`: Configurable `@migaia/part-host/sdk` plugin
 * registering non-request `ahooks:*` hooks pointing directly to `'ahooks'` so bundlers tree-shake
 * every unused hook.
 */
import {
  definePartLibraryPlugin,
  type IPartHostPlugin,
  type IPluginUnitDefinition
} from '@migaia/part-host/sdk'

/** Options accepted by `ahooksCodegenPlugin(options)`. */
export type IAhooksCodegenPluginOptions = {
  /** Whitelist of `ahooks:*` hook ids to register. */
  readonly include?: readonly string[]
  /** `ahooks:*` hook ids to exclude. */
  readonly exclude?: readonly string[]
}

/** Non-request ahooks hooks registered as `ahooks:<kebab>` units (compile-time constant list). */
const AHOOKS_CATALOG = [
  ['use-boolean', 'useBoolean'],
  ['use-toggle', 'useToggle'],
  ['use-debounce', 'useDebounce'],
  ['use-debounce-fn', 'useDebounceFn'],
  ['use-throttle', 'useThrottle'],
  ['use-throttle-fn', 'useThrottleFn'],
  ['use-local-storage-state', 'useLocalStorageState'],
  ['use-session-storage-state', 'useSessionStorageState'],
  ['use-size', 'useSize'],
  ['use-in-viewport', 'useInViewport'],
  ['use-click-away', 'useClickAway'],
  ['use-key-press', 'useKeyPress'],
  ['use-interval', 'useInterval'],
  ['use-timeout', 'useTimeout'],
  ['use-previous', 'usePrevious'],
  ['use-counter', 'useCounter'],
  ['use-hover', 'useHover'],
  ['use-scroll', 'useScroll'],
  ['use-event-listener', 'useEventListener'],
  ['use-title', 'useTitle'],
  ['use-favicon', 'useFavicon'],
  ['use-network', 'useNetwork']
] as const

/** Generated plugin unit definitions for all non-request ahooks hooks. */
const AHOOKS_DEFINITIONS: readonly IPluginUnitDefinition[] = AHOOKS_CATALOG.map(([id, fn]) => ({
  id: `ahooks:${id}`,
  kind: 'hook',
  moduleSpecifier: 'ahooks',
  config: { kind: 'hook', use: fn }
}))

/** Creates a configurable ahooks non-request hooks plugin (`ahooks:*`) for `createPartHost`. */
export function ahooksCodegenPlugin(options: IAhooksCodegenPluginOptions = {}): IPartHostPlugin {
  /** Included id set when specified. */
  const include = options.include ? new Set(options.include) : undefined
  /** Excluded id set when specified. */
  const exclude = options.exclude ? new Set(options.exclude) : undefined
  /** Filtered definitions. */
  const definitions =
    !include && !exclude
      ? AHOOKS_DEFINITIONS
      : AHOOKS_DEFINITIONS.filter(
          (def) => (!include || include.has(def.id)) && (!exclude || !exclude.has(def.id))
        )
  return definePartLibraryPlugin({
    name: 'part-hooks-ahooks',
    definitions
  })
}
