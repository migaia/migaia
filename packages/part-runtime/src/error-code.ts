/**
 * Core runtime error codes and runtime error reporting hook (`part.runtime`). Every runtime error
 * crossing a unit boundary carries `source` and `code` and preserves `cause`.
 */

/** Registered error-domain name for the framework core runtime. */
export const ERROR_SOURCE = 'part.runtime' as const

/** Alias for `ERROR_SOURCE` kept for callers referencing the core error domain explicitly. */
export const CORE_ERROR_SOURCE = ERROR_SOURCE

/** Semantic error codes emitted by the core runtime. */
export const CoreErrorCode = {
  /** Persisted store payload was corrupt or structurally invalid. */
  STATE_PERSIST_INVALID: 'STATE_PERSIST_INVALID',
  /** Persisting store state to Web Storage failed (e.g. quota or privacy mode). */
  STATE_PERSIST_WRITE_FAILED: 'STATE_PERSIST_WRITE_FAILED',
  /** A state patch operation had an invalid shape, target type, or ambiguous match. */
  STATE_PATCH_INVALID: 'STATE_PATCH_INVALID',
  /** A state patch operation could not locate its target element or array index. */
  STATE_PATCH_TARGET_MISSING: 'STATE_PATCH_TARGET_MISSING',
  /** HTTP server responded with a non-2xx status code. */
  HTTP_REQUEST_FAILED: 'HTTP_REQUEST_FAILED',
  /** HTTP transport failed before receiving a valid response. */
  HTTP_NETWORK_ERROR: 'HTTP_NETWORK_ERROR',
  /** HTTP request was cancelled by an AbortSignal. */
  HTTP_ABORTED: 'HTTP_ABORTED',
  /** A progress listener threw during upload/download reporting. */
  HTTP_PROGRESS_CALLBACK_FAILED: 'HTTP_PROGRESS_CALLBACK_FAILED',
  /** A scoped store hook ran without an ancestor Provider for that scope. */
  STORE_SCOPE_MISSING: 'STORE_SCOPE_MISSING',
  /** A reducer store received an unknown action or invalid payload key in dev. */
  STORE_DISPATCH_INVALID: 'STORE_DISPATCH_INVALID',
  /** A context consumer rendered without an ancestor Provider for that context. */
  CONTEXT_PROVIDER_MISSING: 'CONTEXT_PROVIDER_MISSING',
  /** A resource operation rejected with a non-Error value. */
  RESOURCE_LOAD_FAILED: 'RESOURCE_LOAD_FAILED',
  /** An `http-api` endpoint call referenced an unknown endpoint or failed validation. */
  HTTP_API_ERROR: 'HTTP_API_ERROR',
  /** A form submission was rejected due to validation failure or submit handler error. */
  FORM_SUBMIT_FAILED: 'FORM_SUBMIT_FAILED',
  /** A browser download failed due to missing filename, missing source payload, or transport error. */
  DOWNLOAD_FAILED: 'DOWNLOAD_FAILED',
  /** A multi-store transaction referenced a store that does not support batching and rollback. */
  TRANSACTION_UNSUPPORTED_STORE: 'TRANSACTION_UNSUPPORTED_STORE',
  /**
   * A stream resource stopped without retrying: the transport answered a fatal outcome (4xx other
   * than 408/429, wrong content type, non-string body) or the open function or a request
   * interceptor threw. The snapshot goes to `error` with the original error on `cause`; the caller
   * fixes the request or server and resubscribes.
   */
  STREAM_CONNECT_FAILED: 'STREAM_CONNECT_FAILED',
  /**
   * A stream reached `retry.maxAttempts` consecutive failed connections and stopped reconnecting.
   * The last connection error is on `cause`; a new subscriber after close starts over.
   */
  STREAM_RETRY_EXHAUSTED: 'STREAM_RETRY_EXHAUSTED',
  /**
   * One stream event body was not valid JSON. Reported only: the event is skipped and the
   * connection stays open. `cause` is the native `SyntaxError`.
   */
  STREAM_EVENT_PARSE_FAILED: 'STREAM_EVENT_PARSE_FAILED',
  /**
   * A stream fold function threw for one event. Reported only: the previous data is kept and the
   * connection stays open. `cause` is the thrown error.
   */
  STREAM_FOLD_FAILED: 'STREAM_FOLD_FAILED',
  /**
   * `send` was called on a stream that cannot send now: it is not a WebSocket stream, its
   * connection is not open, or a text stream got a value that is not a string. Thrown as a native
   * `TypeError`; nothing is sent. The caller waits for `connection.state === 'open'` or fixes the
   * message.
   */
  STREAM_SEND_UNAVAILABLE: 'STREAM_SEND_UNAVAILABLE',
  /**
   * `PageAgent.act` named an address and row with no mounted agent target, including one that
   * unmounted while `authorize` ran. Nothing runs; the agent takes a new snapshot.
   */
  AGENT_TARGET_UNKNOWN: 'AGENT_TARGET_UNKNOWN',
  /**
   * `PageAgent.act` named an event the node did not declare in its page `agent.events`. Only
   * declared events are handed to agents; nothing runs.
   */
  AGENT_ACTION_UNTRUSTED: 'AGENT_ACTION_UNTRUSTED',
  /**
   * `PageAgent` refused a snapshot or action: the host's `authorize` returned false or threw (its
   * error is on `cause`), or the target element is disabled. Nothing runs.
   */
  AGENT_ACTION_DENIED: 'AGENT_ACTION_DENIED',
  /**
   * The event handler run by `PageAgent.act` threw. The original error is on `cause`; the page
   * handled it as it handles a user's click.
   */
  AGENT_ACTION_FAILED: 'AGENT_ACTION_FAILED'
} as const

/** Union of all core runtime error code strings. */
export type CoreErrorCode = keyof typeof CoreErrorCode

/** Error carrying the canonical `source` and `code` fields while preserving native Error prototype. */
export type ICodedError = Error & {
  readonly source: string
  readonly code: string
}

/** Listener notified whenever the runtime reports a non-fatal or caught error. */
export type IRuntimeErrorListener = (error: unknown) => void

/** Active runtime error listeners registered through `onRuntimeError`. */
const errorListeners = new Set<IRuntimeErrorListener>()

/**
 * Constructs a native Error tagged with `CORE_ERROR_SOURCE` and `code`, preserving any original
 * `cause` so error chains remain inspectable across package and unit boundaries.
 */
export function createCoreError(
  code: CoreErrorCode,
  message: string,
  cause?: unknown
): ICodedError {
  /** Native Error instance with optional cause chain preserved. */
  const error = cause === undefined ? new Error(message) : new Error(message, { cause })
  return Object.assign(error, { source: CORE_ERROR_SOURCE, code })
}

/**
 * Registers a listener for reported runtime errors (such as `STATE_PERSIST_INVALID` or throwing
 * progress callbacks). Returns an unsubscribe function.
 */
export function onRuntimeError(listener: IRuntimeErrorListener): () => void {
  errorListeners.add(listener)
  return () => {
    errorListeners.delete(listener)
  }
}

/**
 * Reports an error through all registered runtime error listeners. Never throws, even if a listener
 * itself fails.
 */
export function reportError(error: unknown): void {
  for (const listener of errorListeners) {
    try {
      listener(error)
    } catch {
      /* isolate listener failures from the caller */
    }
  }
}
