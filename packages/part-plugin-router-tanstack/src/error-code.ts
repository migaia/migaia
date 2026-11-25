/** Stable error domain owned by this code table; it names the TanStack router engine adapter. */
export const ERROR_SOURCE = 'part.router.tanstack'

/**
 * The single declaration site of this package's `part.router.tanstack` error codes. Code values are
 * public API.
 */
export const PartRouterTanstackErrorCode = {
  /**
   * An assembly option of `tanstackRouter(options)` is not valid: `mode` is not `history`, `hash`
   * or `memory`, `initialEntries` holds a path without a leading `/`, `trailingSlash` is not
   * `always`, `never` or `preserve`, `caseSensitive` / `viewTransition` is not a boolean, `wrap` is
   * not a component function, or `context` is not an object. Thrown as a `TypeError` when the
   * plugin is created, before any host uses it; fix the option the message names.
   */
  engineOptionInvalid: 'ENGINE_OPTION_INVALID'
} as const

/** Value union of this package's `part.router.tanstack` error codes. */
export type IPartRouterTanstackErrorCode =
  (typeof PartRouterTanstackErrorCode)[keyof typeof PartRouterTanstackErrorCode]
