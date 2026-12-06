/**
 * Protocol strings of server-sent events (WHATWG HTML "Server-sent events"). The parser, the fetch
 * transport and `ResourceStream` share them; servers and interceptors see the same header names.
 */

/** HTTP header names used by stream connections. */
export const SseHeader = {
  /** Request header carrying the id of the last event received, so the server can resume. */
  lastEventId: 'Last-Event-ID',
  /** Request header announcing that the client expects an event stream. */
  accept: 'Accept',
  /** Response header read on 429 and 503 answers: seconds to wait before reconnecting. */
  retryAfter: 'Retry-After',
  /** Response header that must name `text/event-stream` on a 2xx answer. */
  contentType: 'content-type'
} as const

/** Media type of an event stream; also sent as the `Accept` value. */
export const SSE_CONTENT_TYPE = 'text/event-stream'

/** Event type used when an event has no `event:` field. */
export const SSE_DEFAULT_EVENT_TYPE = 'message'

/** Field names the parser understands; any other field is ignored by the standard. */
export const SseField = {
  /** One line of event data; several lines are joined with `\n`. */
  data: 'data',
  /** Event type for the event being built. */
  event: 'event',
  /** Last event id; ignored when the value contains NUL. */
  id: 'id',
  /** Reconnection delay in milliseconds; ignored unless all ASCII digits. */
  retry: 'retry'
} as const
