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
  /**
   * Thrown into a stream snapshot when it cannot connect and will not retry. Names only the
   * resource operation id: URL, headers and server text stay on `cause`.
   */
  streamConnectFailed(id: string): string {
    return `Stream "${id}" failed to connect and will not retry`
  },
  /**
   * Fatal transport outcome when a stream request carries a body that is not a string; event
   * streams are reopened on every reconnect, so the body must be replayable text.
   */
  streamBodyNotText(): string {
    return 'Stream request body must be a string'
  },
  /** Fatal transport outcome when a 2xx stream response is not `text/event-stream`. */
  streamNotEventStream(status: number): string {
    return `Stream response with status ${status} is not an event stream`
  },
  /**
   * Thrown by `send` when stream `id` cannot send; `reason` says why in plain words. The message
   * itself is never quoted, so no user content reaches logs.
   */
  streamSendUnavailable(id: string, reason: string): string {
    return `Stream "${id}" cannot send: ${reason}`
  },
  /** Reason of `streamSendUnavailable` for a stream that is not a WebSocket stream. */
  streamSendNotWebSocket: 'only WebSocket streams send messages',
  /** Reason of `streamSendUnavailable` while the connection is not open. */
  streamSendNotOpen: 'the connection is not open',
  /** Reason of `streamSendUnavailable` for a non-string message on a text stream. */
  streamSendNotText: 'a text stream sends only strings',
  /** Thrown by `PageAgent.act` when no node is mounted at `at` (address, with `#row` in a list). */
  agentTargetUnknown(at: string): string {
    return `No agent target is mounted at "${at}"`
  },
  /** Thrown by `PageAgent.act` when `event` is not declared for agents on `address`. */
  agentActionUntrusted(address: string, event: string): string {
    return `Event "${event}" of "${address}" is not handed to agents`
  },
  /** Thrown by `PageAgent` when authorization or a disabled element refuses `event` on `subject`. */
  agentActionDenied(subject: string, event: string): string {
    return `Agent may not run "${event}" on "${subject}"`
  },
  /** Thrown by `PageAgent.act` when the handler of `event` on `address` threw. */
  agentActionFailed(address: string, event: string): string {
    return `Event "${event}" of "${address}" failed`
  },
  /** Thrown into a stream snapshot after `attempts` consecutive failed connections. */
  streamRetryExhausted(id: string, attempts: number): string {
    return `Stream "${id}" stopped after ${attempts} failed connection attempts`
  },
  /**
   * Reported when event number `index` of a stream is not valid JSON. Event data and id are left
   * out on purpose; the parser error is on `cause`.
   */
  streamEventParseFailed(id: string, index: number): string {
    return `Stream "${id}" event #${index} is not valid JSON and was skipped`
  },
  /** Reported when the fold function throws for event number `index`; previous data is kept. */
  streamFoldFailed(id: string, index: number): string {
    return `Stream "${id}" fold failed on event #${index}; previous data kept`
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

/**
 * Messages of the built-in model field rules, per language. A form shows them when a field breaks
 * `required`, `minLength`, `maxLength`, `pattern`, `min`, `max` or an enum's `options` and declares
 * no `message`; `label` is the field label as the page shows it. English is used for any language
 * without its own table. Read by `validateModelField`.
 */
export const formRuleText = {
  en: {
    /** Field left empty. */
    required: (label: string): string => `${label} is required`,
    /** Text shorter than `minLength`. */
    minLength: (label: string, n: number): string => `${label} must be at least ${n} characters`,
    /** Text longer than `maxLength`. */
    maxLength: (label: string, n: number): string => `${label} must be at most ${n} characters`,
    /** Text not matching `pattern`. */
    pattern: (label: string): string => `${label} format is invalid`,
    /** Number below `min`. */
    min: (label: string, n: number): string => `${label} must be at least ${n}`,
    /** Number above `max`. */
    max: (label: string, n: number): string => `${label} must be at most ${n}`,
    /** Enum value outside `options`. */
    oneOf: (label: string, options: readonly string[]): string =>
      `${label} must be one of: ${options.join(', ')}`
  },
  zh: {
    /** Field left empty. */
    required: (label: string): string => `${label}为必填项`,
    /** Text shorter than `minLength`. */
    minLength: (label: string, n: number): string => `${label}至少需要${n}个字符`,
    /** Text longer than `maxLength`. */
    maxLength: (label: string, n: number): string => `${label}最多${n}个字符`,
    /** Text not matching `pattern`. */
    pattern: (label: string): string => `${label}格式不正确`,
    /** Number below `min`. */
    min: (label: string, n: number): string => `${label}不能小于${n}`,
    /** Number above `max`. */
    max: (label: string, n: number): string => `${label}不能大于${n}`,
    /** Enum value outside `options`. */
    oneOf: (label: string, options: readonly string[]): string =>
      `${label}只能是以下之一：${options.join(', ')}`
  }
} as const
