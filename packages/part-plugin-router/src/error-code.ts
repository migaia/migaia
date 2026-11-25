/** Stable error domain owned by this code table; it names the part router plugin. */
export const ERROR_SOURCE = 'part.router'

/** The single declaration site for `part.router` error codes. Code values are public API. */
export const PartRouterErrorCode = {
  /**
   * The outlet matched a route whose blueprint is not loaded (missing from the snapshot or never
   * loaded). Reported once through diagnostics; the outlet shows `fallback`, or stays empty.
   */
  targetMissing: 'ROUTER_TARGET_MISSING',
  /**
   * A navigation target (`to`, `query.next` or a route `redirect`) is not an in-site path (one
   * leading `/`, not `//`, not an absolute URL). Nothing navigates; pass an in-site path.
   */
  navigateUnsafePath: 'NAVIGATE_UNSAFE_PATH',
  /**
   * A navigation guard threw or its promise rejected. The navigation is cancelled (`navigate`
   * returns false) and this error is reported with the original on `cause`; fix the guard and
   * navigate again.
   */
  navigationGuardFailed: 'NAVIGATION_GUARD_FAILED',
  /**
   * A segment of a navigation target (`router.navigate@1` `to`, `router-link@1` `to`) did not
   * evaluate to a non-empty string; nothing navigates. Bind each segment to a string value.
   */
  argsInvalid: 'ARGS_INVALID',
  /**
   * `router.navigate@1` `href` is not an absolute `http:`/`https:` address (`javascript:`, `data:`
   * and relative text included). Nothing loads or opens; external addresses go with `mode:
   * 'assign'` or a `target` other than `_self`.
   */
  navigateHrefInvalid: 'NAVIGATE_HREF_INVALID',
  /**
   * `router.navigate@1` has a `target` other than `_self` but no window service is provided (the
   * dom plugin is not installed). Nothing opens; install `domPlugin()` in the host.
   */
  navigateWindowUnavailable: 'NAVIGATE_WINDOW_UNAVAILABLE',
  /**
   * `router.submit@1` found no matched route entry with an `action` for its target (`to`, else the
   * current path) among the mounted outlets. Nothing runs; the chain's `catch` receives it. Declare
   * `action` on the route or submit to a route that has one.
   */
  routeActionMissing: 'ROUTE_ACTION_MISSING',
  /**
   * The query of a navigation does not match the `search` JSON Schema of a matched route entry.
   * Nothing navigates and no guard is asked; fix the query or the schema.
   */
  routeSearchInvalid: 'ROUTE_SEARCH_INVALID'
} as const

/** Value union of every `part.router` error code. */
export type IPartRouterErrorCode = (typeof PartRouterErrorCode)[keyof typeof PartRouterErrorCode]
