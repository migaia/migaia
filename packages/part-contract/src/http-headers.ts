/**
 * The `TS-` header series of the platform service's HTTP interface. The service, the app servers in
 * front of it and the command line all read the names from here, so a header is renamed or added in
 * one place. Names are lower case, as HTTP/2 sends them.
 */

/** Names of the platform's own HTTP headers. */
export const TsHeader = {
  /**
   * Request: the caller's credential, as `Session <id>`, `Bearer <token>` or `AppClient <secret>`.
   * The standard `Authorization` header is left to a project's own backend.
   */
  authorization: 'ts-authorization',
  /** Request: the app client credential of an app server, sent beside a user session. */
  appClient: 'ts-app-client',
  /** Request: the browser's connection address, reported by an app server. */
  clientAddress: 'ts-client-address',
  /** Request: the browser's `user-agent`, reported by an app server. */
  clientAgent: 'ts-client-agent',
  /** Request: percent-encoded file name of an uploaded asset. */
  assetName: 'ts-asset-name',
  /** Response to an app server: the session id to store; never exposed to a browser. */
  sessionSet: 'ts-session-set',
  /** Response to an app server: lifetime in seconds of the session in `sessionSet`. */
  sessionMaxAge: 'ts-session-max-age',
  /** Response to an app server: the session ended and its cookie must go. */
  sessionClear: 'ts-session-clear',
  /**
   * Response: the code of a failure, equal to `error.code` of the body. A client matches it to show
   * its own translated text.
   */
  errorCode: 'ts-error-code',
  /**
   * Response: English text of a failure, for a client that has no text for the code. Encoded by
   * `encodeHeaderText`; read it with `decodeHeaderText`.
   */
  errorMessage: 'ts-error-message',
  /**
   * Both ways: the id of one request. The service keeps a caller's id that matches
   * `TS_REQUEST_ID_PATTERN` and makes one otherwise; every answer carries it.
   */
  requestId: 'ts-request-id'
} as const

/** One `TS-` header name. */
export type ITsHeaderName = (typeof TsHeader)[keyof typeof TsHeader]

/**
 * Request headers a browser on an allowed origin may send: the value of
 * `Access-Control-Allow-Headers`. A header a browser must send is added here by name; the list
 * never holds `*`.
 */
export const TS_BROWSER_REQUEST_HEADERS: readonly string[] = [
  'content-type',
  'if-none-match',
  // A stream that reconnects names the last event it saw, so the server can resend what it missed.
  'last-event-id',
  TsHeader.appClient,
  TsHeader.assetName,
  TsHeader.authorization,
  TsHeader.requestId
]

/**
 * Response headers a browser on an allowed origin may read: the value of
 * `Access-Control-Expose-Headers`. The session headers are absent on purpose: a session id never
 * reaches page code.
 */
export const TS_BROWSER_RESPONSE_HEADERS: readonly string[] = [
  'etag',
  TsHeader.errorCode,
  TsHeader.errorMessage,
  TsHeader.requestId
]

/** Form of a request id the service keeps: 8 to 64 letters, digits, `.`, `_` or `-`. */
export const TS_REQUEST_ID_PATTERN = /^[A-Za-z0-9._-]{8,64}$/

/** Characters a header value cannot carry as they are: `%` and everything outside printable ASCII. */
const HEADER_UNSAFE = /[^\x20-\x7e]|%/gu

/**
 * Text as a header value: printable ASCII stays readable, `%` and every other character become
 * percent-encoded UTF-8, because a header value holds single bytes only.
 */
export function encodeHeaderText(text: string): string {
  return text.replace(HEADER_UNSAFE, encodeURIComponent)
}

/** Failure a response names in its `TS-` headers. */
export type ITsFailure = {
  /** `TS-Error-Code`: the code a client matches to its own translated text. */
  readonly code: string
  /** Decoded `TS-Error-Message`, shown only when the client has no text for the code; may be empty. */
  readonly message: string
}

/**
 * The failure named by `TS-Error-Code` and `TS-Error-Message` of a response, or undefined when the
 * response names no code (a success, or an answer that did not come from the service). `headers` is
 * any `Headers`-like reader, so the package needs no DOM types.
 */
export function readTsFailure(headers: {
  get(name: string): string | null
}): ITsFailure | undefined {
  /** Failure code. */
  const code = headers.get(TsHeader.errorCode) ?? ''
  if (code === '') return undefined
  return { code, message: decodeHeaderText(headers.get(TsHeader.errorMessage) ?? '') }
}

/**
 * Text of a header value written by `encodeHeaderText`. A value that is not valid percent-encoding
 * (another server wrote it) is returned unchanged: the text is a display fallback, so an unreadable
 * value is shown as sent instead of failing the caller.
 */
export function decodeHeaderText(value: string): string {
  try {
    return decodeURIComponent(value)
  } catch {
    return value
  }
}
