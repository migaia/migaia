/**
 * Isolated router plugin error codes (`part.router`). Preserves native Error identity and original
 * `cause` across codegen and runtime boundaries.
 */
import { reportError, type ICodedError } from '@migaia/part-runtime'

/** Registered error-domain name for the router plugin and its engine adapters. */
export const ERROR_SOURCE = 'part.router' as const
/** Alias for `ERROR_SOURCE`. */
export const ROUTER_ERROR_SOURCE = ERROR_SOURCE

/** Semantic error codes emitted by `router:*` and router engine adapters. */
export const RouterErrorCode = {
  /** Requested router adapter engine is not supported (`'react-router'` or `'tanstack'`). */
  INVALID_ENGINE: 'INVALID_ENGINE',
  /** Route record is structurally invalid (missing path or target). */
  INVALID_ROUTE: 'INVALID_ROUTE',
  /** Navigating to a route failed inside the active router adapter. */
  NAVIGATION_FAILED: 'NAVIGATION_FAILED',
  /** Route loader failed while loading resource data for a matched route. */
  LOADER_FAILED: 'LOADER_FAILED',
  /** Route action effect failed while handling a submitted payload. */
  ACTION_FAILED: 'ACTION_FAILED',
  /** `submitAction` was called on a route that declares no `action` handler. */
  ACTION_MISSING: 'ACTION_MISSING',
  /** Pre-activation route guard threw an error while evaluating access. */
  GUARD_FAILED: 'GUARD_FAILED',
  /** Prefetching a lazy route chunk failed. */
  PREFETCH_FAILED: 'PREFETCH_FAILED'
} as const

/** Union of all router plugin error code keys. */
export type RouterErrorCode = keyof typeof RouterErrorCode

/** Constructs a coded router error tagged with `ROUTER_ERROR_SOURCE`, preserving `cause`. */
export function createRouterError(
  code: RouterErrorCode,
  message: string,
  cause?: unknown
): ICodedError {
  /** Native Error instance keeping original cause chain when supplied. */
  const base = cause === undefined ? new Error(message) : new Error(message, { cause })
  return Object.assign(base, { source: ROUTER_ERROR_SOURCE, code: RouterErrorCode[code] })
}

/** Constructs and reports a coded router error through the framework runtime error hook. */
export function reportRouterError(
  code: RouterErrorCode,
  message: string,
  cause?: unknown
): ICodedError {
  /** Coded error reported to registered runtime error listeners. */
  const coded = createRouterError(code, message, cause)
  reportError(coded)
  return coded
}
