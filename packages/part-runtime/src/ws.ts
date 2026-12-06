/**
 * `websocket` Feature contract and its default `browserWebSocket` implementation. A WebSocket
 * stream reports to the same sink as an SSE stream: `opened` when the socket opens, one `events`
 * batch per text message, and one `finished` outcome chosen by the close code. The open call
 * returns a channel the stream sends text frames through.
 */
import type { IRawSseEvent, ISseOutcome, ISseSink } from './sse.ts'
import { WsCloseCode, WS_MESSAGE_EVENT_TYPE, WsScheme } from './ws-text.ts'

/** Address and sub-protocols of one WebSocket connection. */
export type IWsRequest = {
  readonly url: string
  readonly protocols: readonly string[]
}

/** Sends text frames on one open connection. */
export type IWsChannel = {
  send(text: string): void
}

/** Replaceable WebSocket stream transport. */
export type IWsFeature = {
  readonly name: string
  open(request: IWsRequest, sink: ISseSink, signal: AbortSignal): IWsChannel
}

/** Close codes that refuse the connection for good; reconnecting cannot help. */
const FATAL_CODES: ReadonlySet<number> = new Set([
  WsCloseCode.protocolError,
  WsCloseCode.unsupportedData,
  WsCloseCode.invalidPayload,
  WsCloseCode.policyViolation,
  WsCloseCode.messageTooBig,
  WsCloseCode.mandatoryExtension
])

/** Close codes of a normal end; the stream reconnects at once. */
const ENDED_CODES: ReadonlySet<number> = new Set([WsCloseCode.normal, WsCloseCode.goingAway])

/**
 * `ws(s)` address of `url`: `http(s)` becomes `ws(s)`, a relative address resolves against the
 * page. Any other scheme stays as given and the socket constructor rejects it.
 */
export function toWebSocketUrl(url: string): string {
  /** Absolute address. */
  const absolute = new URL(url, globalThis.location?.href)
  if (absolute.protocol === WsScheme.http) absolute.protocol = WsScheme.ws
  else if (absolute.protocol === WsScheme.https) absolute.protocol = WsScheme.wss
  return absolute.href
}

/** Outcome of a close with `code`; `error` is what the outcome carries as the cause. */
export function closeOutcome(code: number, error: unknown): ISseOutcome {
  if (ENDED_CODES.has(code)) return { kind: 'ended' }
  if (
    FATAL_CODES.has(code) ||
    (code >= WsCloseCode.appFatalFirst && code <= WsCloseCode.appFatalLast)
  )
    return { kind: 'fatal', error }
  return { kind: 'retryable', error }
}

/** One connection: routes socket events to the sink until it ends or is aborted. */
class WsConnection {
  /** Socket of the connection. */
  readonly #socket: WebSocket
  /** Sink of the stream; cleared once the connection is over. */
  #sink: ISseSink | undefined

  /** Opens the socket and wires its events; an already aborted signal opens nothing. */
  constructor(request: IWsRequest, sink: ISseSink, signal: AbortSignal) {
    this.#sink = sink
    this.#socket = new WebSocket(toWebSocketUrl(request.url), [...request.protocols])
    this.#socket.addEventListener('open', () => this.#sink?.opened())
    this.#socket.addEventListener('message', (event) => this.#onMessage(event))
    this.#socket.addEventListener('close', (event) => this.#onClose(event))
    signal.addEventListener('abort', () => this.#abort(), { once: true })
    if (signal.aborted) this.#abort()
  }

  /** Sends one text frame. */
  send(text: string): void {
    this.#socket.send(text)
  }

  /** Hands one text message to the sink; binary frames are not supported and are ignored. */
  #onMessage(event: MessageEvent): void {
    if (typeof event.data !== 'string') return
    /** Batch of this message. */
    const batch: IRawSseEvent[] = [{ type: WS_MESSAGE_EVENT_TYPE, data: event.data }]
    this.#sink?.events(batch)
  }

  /** Reports the outcome of the close once. */
  #onClose(event: CloseEvent): void {
    /** Sink still listening. */
    const sink = this.#sink
    this.#sink = undefined
    sink?.finished(closeOutcome(event.code, event))
  }

  /** Stops reporting and closes the socket normally. */
  #abort(): void {
    this.#sink = undefined
    this.#socket.close(WsCloseCode.normal)
  }
}

/** Default transport over the host `WebSocket` class. */
class BrowserWebSocketTransport implements IWsFeature {
  /** Transport name. */
  readonly name = 'websocket'

  /** Opens one connection and returns its send channel. */
  open(request: IWsRequest, sink: ISseSink, signal: AbortSignal): IWsChannel {
    return new WsConnection(request, sink, signal)
  }
}

/** Default WebSocket transport. */
export const browserWebSocket: IWsFeature = new BrowserWebSocketTransport()

/** Active `websocket` Feature (defaults to `browserWebSocket`). */
let activeWsFeature: IWsFeature = browserWebSocket

/** Returns the active WebSocket transport. */
export function getWsFeature(): IWsFeature {
  return activeWsFeature
}

/** Replaces the active WebSocket transport (tests, custom hosts). */
export function setWsFeature(feature: IWsFeature): void {
  activeWsFeature = feature
}
