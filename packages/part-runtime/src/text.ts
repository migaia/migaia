/**
 * Canonical error message text factories for the framework core runtime (`part.runtime`). Every
 * core runtime error uses these factories instead of inline string literals.
 */

/** Canonical error messages emitted by the core runtime. */
export const coreErrorText = {
  /** Reported when persisted store JSON cannot be parsed or fails version/shape checks. */
  persistInvalid(key: string): string {
    return `Persisted store payload for "${key}" is invalid; falling back to initial state`
  },
  /** Reported when writing persisted store state to Web Storage fails. */
  persistWriteFailed(key: string): string {
    return `Failed to persist store payload for "${key}"`
  },
  /** Thrown when a state patch operation has an invalid shape, target type, or ambiguous match. */
  statePatchInvalid(path: string, detail: string): string {
    return `Invalid state patch at "${path}": ${detail}`
  },
  /** Thrown when a state patch operation cannot find its requested array element or index. */
  statePatchTargetMissing(path: string, detail: string): string {
    return `State patch target missing at "${path}": ${detail}`
  },
  /** Thrown when an HTTP response returns a non-2xx status code. */
  httpStatus(status: number, statusText: string): string {
    return `HTTP request failed with status ${status}${statusText ? ` ${statusText}` : ''}`
  },
  /** Thrown when an HTTP request fails due to a network or transport error. */
  httpNetworkError(url: string): string {
    return `HTTP network error while requesting "${url}"`
  },
  /** Thrown when an HTTP request is aborted via AbortSignal. */
  httpAborted(url: string): string {
    return `HTTP request aborted for "${url}"`
  },
  /** Reported when an HTTP progress callback throws; the request itself continues unaffected. */
  httpProgressCallbackFailed(): string {
    return 'HTTP progress callback threw an error; request execution continues'
  },
  /** Thrown when a page- or section-scoped store is accessed outside its owning Provider. */
  storeScopeMissing(storeId: string, scope: string): string {
    return `Store "${storeId}" requires a "${scope}" scope provider`
  },
  /** Thrown or reported when `dispatch` is called without a reducer or with disallowed payload keys. */
  storeDispatchInvalid(detail: string): string {
    return `Store dispatch failed: ${detail}`
  },
  /** Thrown when a context consumer renders without an ancestor Provider. */
  contextProviderMissing(contextId: string): string {
    return `Context "${contextId}" requires an ancestor provider node`
  },
  /**
   * Wraps a non-Error thrown value from a resource operation so snapshot.error stays an Error with
   * cause.
   */
  resourceLoadFailed(resourceId: string): string {
    return `Resource "${resourceId}" failed with a non-Error rejection`
  },
  /** Thrown when an `http-api` table call fails or names an unregistered endpoint. */
  httpApiError(endpoint: string, detail: string): string {
    return `HTTP API "${endpoint}" failed: ${detail}`
  },
  /** Thrown when form validation or submission fails. */
  formSubmitFailed(modelId: string, detail: string): string {
    return `Form "${modelId}" submit failed: ${detail}`
  },
  /** Thrown when a browser download request is misconfigured or fails. */
  downloadFailed(detail: string): string {
    return `Download failed: ${detail}`
  },
  /** Thrown when `runTransaction` receives a store that lacks batch/rollback support. */
  transactionUnsupportedStore(): string {
    return 'Transaction requires built-in stores supporting beginBatch, commitBatch, and rollbackBatch'
  },
  /** Reported once per burst window when excess `app.error` events were dropped by the rate limit. */
  errorEventsDropped(dropped: number): string {
    return `Dropped ${dropped} error event(s) due to rate limit`
  }
} as const
