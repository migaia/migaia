/** Stable error domain of the console application; it names the role, not a package path. */
export const ERROR_SOURCE = 'part.console'

/**
 * The single declaration site for `part.console` error codes. The first three travel in HTTP error
 * bodies shaped like catalog refusals (`{ error: { source, code, message } }`), so the workbench
 * command transport decodes them the same way; the last one is a startup failure.
 */
export const PartConsoleErrorCode = {
  /**
   * A path below `/api/` is not on the forwarding whitelist, or one of its segments is empty, a dot
   * segment or holds an encoded `/` (HTTP 404). The caller has a programming defect; do not retry.
   */
  apiRouteUnknown: 'CONSOLE_API_ROUTE_UNKNOWN',
  /**
   * A write request (not `GET` or `HEAD`) carries no `Origin`, or one that is not the console
   * origin (HTTP 403); it is not forwarded. A console page may refresh and retry; other origins
   * must not.
   */
  originRejected: 'CONSOLE_ORIGIN_REJECTED',
  /**
   * The catalog could not be reached or the connection broke (HTTP 502). The outcome is unknown:
   * nothing is retried automatically; the page reads its data again, and a new user action uses a
   * new idempotency key.
   */
  upstreamUnavailable: 'CONSOLE_UPSTREAM_UNAVAILABLE',
  /**
   * The page bundle failed to build at start. Thrown as a native `AggregateError` whose `errors`
   * hold the bundler logs; nothing listens. Fix the page source and start again.
   */
  bundleFailed: 'CONSOLE_BUNDLE_FAILED'
} as const

/** Value union of every `part.console` error code. */
export type IPartConsoleErrorCode = (typeof PartConsoleErrorCode)[keyof typeof PartConsoleErrorCode]
