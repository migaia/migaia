/** Stable error domain owned by this code table; it names the React Router engine adapter. */
export const ERROR_SOURCE = 'part.router.react-router'

/**
 * The single declaration site of this package's `part.router.react-router` error codes. Code values
 * are public API.
 */
export const PartReactRouterErrorCode = {
  /**
   * `reactRouterEngine(options)` received an option it does not map: a key outside its option set
   * (React Router options the adapter leaves out on purpose, such as `dataStrategy`,
   * `patchRoutesOnNavigation`, `hydrationData` or `getContext`), a `mode` other than `browser`,
   * `hash` or `memory`, a memory-only option (`initialEntries`, `initialIndex`) outside memory
   * mode, `window` in memory mode, or a value of the wrong shape (a non-integer `initialIndex`).
   * The path prefix is the router plugin's `base`, so `basename` is refused too. Thrown as a
   * `TypeError` when the plugin is created; fix the assembly options.
   */
  engineOptionInvalid: 'ENGINE_OPTION_INVALID'
} as const

/** Value union of this package's `part.router.react-router` error codes. */
export type IPartReactRouterErrorCode =
  (typeof PartReactRouterErrorCode)[keyof typeof PartReactRouterErrorCode]
