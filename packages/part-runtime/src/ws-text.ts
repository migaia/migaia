/**
 * Fixed values of the WebSocket stream transport: close codes it maps to outcomes, the event type
 * each message gets, and the address schemes it rewrites. Close codes come from RFC 6455 §7.4.
 */

/** WebSocket close codes the transport tells apart. */
export const WsCloseCode = {
  /** Normal close; the stream reconnects at once. */
  normal: 1000,
  /** The server is going away (restart); the stream reconnects at once. */
  goingAway: 1001,
  /** Protocol error; reconnecting cannot help. */
  protocolError: 1002,
  /** The server cannot accept the data type; reconnecting cannot help. */
  unsupportedData: 1003,
  /** A message was not valid for its type; reconnecting cannot help. */
  invalidPayload: 1007,
  /** The server refused by policy (for example an origin it does not trust). */
  policyViolation: 1008,
  /** A message was too big for the server. */
  messageTooBig: 1009,
  /** The client required an extension the server did not offer. */
  mandatoryExtension: 1010,
  /** First application code an app uses to refuse a client for good (4000–4499). */
  appFatalFirst: 4000,
  /** Last application code an app uses to refuse a client for good. */
  appFatalLast: 4499
} as const

/** Event type every WebSocket message gets, matching the SSE default so folds treat both alike. */
export const WS_MESSAGE_EVENT_TYPE = 'message'

/** Address schemes, as `URL.protocol` spells them, that the transport rewrites. */
export const WsScheme = {
  /** Plain HTTP, rewritten to `ws:`. */
  http: 'http:',
  /** HTTPS, rewritten to `wss:`. */
  https: 'https:',
  /** Plain WebSocket. */
  ws: 'ws:',
  /** WebSocket over TLS. */
  wss: 'wss:'
} as const
