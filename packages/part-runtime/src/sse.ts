/**
 * Server-sent events transport (`part.runtime`): a chunking-proof WHATWG parser, the replaceable
 * `sse` Feature contract and its default `fetchSse` implementation. A transport reports each
 * connection as one outcome; `ResourceStream` decides what to do with it.
 */
import { CoreErrorCode, createCoreError } from './error-code.ts'
import type { IHttpInterceptorRequest } from './http-api.ts'
import { SSE_CONTENT_TYPE, SSE_DEFAULT_EVENT_TYPE, SseField, SseHeader } from './sse-text.ts'
import { coreErrorText } from './text.ts'

/** One event as parsed from the wire; `data` is the raw text, `id` the last event id if any. */
export type IRawSseEvent = {
  readonly type: string
  readonly id?: string
  readonly data: string
}

/** Events parsed from one network chunk and the last valid `retry:` value in it. */
export type ISseChunk = {
  readonly events: readonly IRawSseEvent[]
  readonly retryMs?: number
}

/**
 * Result of one connection. `ended`: the server closed the stream normally, reconnect. `stopped`:
 * 204, do not reconnect. `retryable`: network error, 5xx, 408 or 429 (with `retryAfterMs` from
 * `Retry-After` on 429/503). `fatal`: any other failure, do not reconnect.
 */
export type ISseOutcome =
  | { readonly kind: 'ended' }
  | { readonly kind: 'stopped' }
  | { readonly kind: 'retryable'; readonly error: unknown; readonly retryAfterMs?: number }
  | { readonly kind: 'fatal'; readonly error: unknown }

/** Callbacks a transport drives for one connection. */
export type ISseSink = {
  /** The server answered 2xx with `text/event-stream`. */
  opened(): void
  /** One network chunk was read; `batch` is empty when it held only comments or partial lines. */
  events(batch: readonly IRawSseEvent[], retryMs?: number): void
  /** The connection is over; called once, and not at all after the signal aborts. */
  finished(outcome: ISseOutcome): void
}

/** Replaceable event stream transport. */
export type ISseFeature = {
  readonly name: string
  open(request: IHttpInterceptorRequest, sink: ISseSink, signal: AbortSignal): void
}

/** Line feed character code. */
const LF = 10
/** Carriage return character code. */
const CR = 13
/** Colon character code; a line starting with it is a comment. */
const COLON = 58
/** Matches a `retry:` value made only of ASCII digits. */
const DIGITS = /^\d+$/

/**
 * Turns event stream bytes into events. Decoding is streaming UTF-8 (multi-byte characters may be
 * split across chunks, a leading BOM is dropped), lines end with CR, LF or CRLF even when the CRLF
 * is split across chunks, and partial lines wait for the next chunk.
 */
export class SseParser {
  /** Streaming UTF-8 decoder; strips the BOM at the start of the stream only. */
  readonly #decoder = new TextDecoder('utf-8')
  /** Pieces of the line not yet ended, joined once when the line ends. */
  readonly #pieces: string[] = []
  /** True when the last chunk ended with CR, so a leading LF in the next chunk is skipped. */
  #afterCr = false
  /** `data` lines of the event being built. */
  readonly #data: string[] = []
  /** Event type of the event being built; empty means `message`. */
  #type = ''
  /** Last event id buffer; persists across events as the standard requires. */
  #lastId = ''
  /** Events completed in the current chunk. */
  #events: IRawSseEvent[] = []
  /** Last valid `retry:` value in the current chunk. */
  #retryMs: number | undefined

  /** Parses one chunk and answers the events it completed. */
  push(bytes: Uint8Array): ISseChunk {
    this.#events = []
    this.#retryMs = undefined
    this.#scan(this.#decoder.decode(bytes, { stream: true }))
    /** Events of this chunk. */
    const events = this.#events
    return this.#retryMs === undefined ? { events } : { events, retryMs: this.#retryMs }
  }

  /** Ends the stream: an unfinished line or event is discarded, never dispatched. */
  end(): void {
    this.#decoder.decode()
    this.#pieces.length = 0
    this.#data.length = 0
    this.#type = ''
    this.#afterCr = false
  }

  /** Splits decoded text into lines and processes each complete one. */
  #scan(text: string): void {
    /** Index of the next character to read. */
    let i = 0
    if (this.#afterCr && text.length > 0) {
      if (text.charCodeAt(0) === LF) i = 1
      this.#afterCr = false
    }
    /** Start of the current line inside `text`. */
    let start = i
    for (; i < text.length; i += 1) {
      /** Current character code. */
      const code = text.charCodeAt(i)
      if (code !== CR && code !== LF) continue
      this.#pieces.push(text.slice(start, i))
      /** The completed line. */
      const line = this.#pieces.join('')
      this.#pieces.length = 0
      this.#line(line)
      if (code === CR) {
        if (i + 1 >= text.length) this.#afterCr = true
        else if (text.charCodeAt(i + 1) === LF) i += 1
      }
      start = i + 1
    }
    if (start < text.length) this.#pieces.push(text.slice(start))
  }

  /** Applies one complete line: blank dispatches, `:` is a comment, otherwise a field. */
  #line(line: string): void {
    if (line.length === 0) {
      this.#dispatch()
      return
    }
    if (line.charCodeAt(0) === COLON) return
    /** Position of the field/value separator. */
    const colon = line.indexOf(':')
    /** Field name. */
    const field = colon < 0 ? line : line.slice(0, colon)
    /** Raw value after the colon. */
    const rest = colon < 0 ? '' : line.slice(colon + 1)
    this.#field(field, rest.startsWith(' ') ? rest.slice(1) : rest)
  }

  /** Applies one field to the event being built. */
  #field(field: string, value: string): void {
    if (field === SseField.data) this.#data.push(value)
    else if (field === SseField.event) this.#type = value
    else if (field === SseField.id) {
      if (!value.includes('\u0000')) this.#lastId = value
    } else if (field === SseField.retry && DIGITS.test(value)) this.#retryMs = Number(value)
  }

  /** Completes the event being built; an event without data is dropped. */
  #dispatch(): void {
    /** Event type for this event. */
    const type = this.#type === '' ? SSE_DEFAULT_EVENT_TYPE : this.#type
    this.#type = ''
    if (this.#data.length === 0) return
    /** Joined data lines. */
    const data = this.#data.join('\n')
    this.#data.length = 0
    this.#events.push(this.#lastId === '' ? { type, data } : { type, id: this.#lastId, data })
  }
}

/** Merges the stream `Accept` header into the request headers. */
function streamHeaders(headers: Readonly<Record<string, string>> | undefined): Headers {
  /** Outgoing headers. */
  const merged = new Headers(headers)
  merged.set(SseHeader.accept, SSE_CONTENT_TYPE)
  return merged
}

/** Reads `Retry-After` in seconds on 429 and 503 answers. */
function retryAfterMs(response: Response): number | undefined {
  if (response.status !== 429 && response.status !== 503) return undefined
  /** Raw header value. */
  const value = response.headers.get(SseHeader.retryAfter)?.trim()
  return value !== undefined && DIGITS.test(value) ? Number(value) * 1000 : undefined
}

/** True for statuses worth retrying: 408, 429 and every 5xx. */
function isRetryableStatus(status: number): boolean {
  return status === 408 || status === 429 || status >= 500
}

/** Outcome of a response that cannot carry events, or `undefined` when the stream may be read. */
function responseOutcome(response: Response): ISseOutcome | undefined {
  if (response.status === 204) return { kind: 'stopped' }
  if (!response.ok) {
    /** Coded status error; the status text is the server's own and stays here, not in a message. */
    const error = createCoreError(
      CoreErrorCode.HTTP_REQUEST_FAILED,
      coreErrorText.httpStatus(response.status, response.statusText)
    )
    if (!isRetryableStatus(response.status)) return { kind: 'fatal', error }
    /** Server-requested wait. */
    const wait = retryAfterMs(response)
    return wait === undefined
      ? { kind: 'retryable', error }
      : { kind: 'retryable', error, retryAfterMs: wait }
  }
  /** Declared media type. */
  const type = response.headers.get(SseHeader.contentType) ?? ''
  if (type.toLowerCase().startsWith(SSE_CONTENT_TYPE)) return undefined
  return {
    kind: 'fatal',
    error: createCoreError(
      CoreErrorCode.STREAM_CONNECT_FAILED,
      coreErrorText.streamNotEventStream(response.status)
    )
  }
}

/** Default `sse` Feature backed by `fetch` and a streaming body reader. */
class FetchSseTransport implements ISseFeature {
  /** Feature name. */
  readonly name = 'fetch'

  /** Starts the connection; every result reaches `sink`, never a returned promise. */
  open(request: IHttpInterceptorRequest, sink: ISseSink, signal: AbortSignal): void {
    void this.#run(request, sink, signal)
  }

  /** Connects, classifies the answer and reads the body until it ends or fails. */
  async #run(request: IHttpInterceptorRequest, sink: ISseSink, signal: AbortSignal): Promise<void> {
    /** Request body; must be replayable text. */
    const body = request.options.body
    if (body !== undefined && body !== null && typeof body !== 'string') {
      sink.finished({
        kind: 'fatal',
        error: createCoreError(
          CoreErrorCode.STREAM_CONNECT_FAILED,
          coreErrorText.streamBodyNotText()
        )
      })
      return
    }
    /** Server answer. */
    let response: Response
    try {
      response = await fetch(request.url, {
        method: request.options.method ?? 'GET',
        headers: streamHeaders(request.options.headers),
        body: body ?? null,
        cache: 'no-store',
        signal
      })
    } catch (error) {
      if (!signal.aborted) sink.finished({ kind: 'retryable', error })
      return
    }
    /** Outcome decided by the status line and headers alone. */
    const early = responseOutcome(response)
    if (early !== undefined) {
      sink.finished(early)
      return
    }
    sink.opened()
    await this.#read(response, sink, signal)
  }

  /** Feeds every body chunk through a parser and reports the end of the stream. */
  async #read(response: Response, sink: ISseSink, signal: AbortSignal): Promise<void> {
    if (response.body === null) {
      sink.finished({ kind: 'ended' })
      return
    }
    /** Body reader. */
    const reader = response.body.getReader()
    /** Parser for this connection. */
    const parser = new SseParser()
    try {
      for (;;) {
        /** Next chunk. */
        const next = await reader.read()
        if (next.done) break
        if (signal.aborted) return
        /** Events of this chunk. */
        const chunk = parser.push(next.value)
        sink.events(chunk.events, chunk.retryMs)
      }
    } catch (error) {
      if (!signal.aborted) sink.finished({ kind: 'retryable', error })
      return
    }
    parser.end()
    if (!signal.aborted) sink.finished({ kind: 'ended' })
  }
}

/** Default `sse` Feature: `fetch` with a streaming body reader. */
export const fetchSse: ISseFeature = new FetchSseTransport()

/** Active `sse` Feature (defaults to `fetchSse`). */
let activeSseFeature: ISseFeature = fetchSse

/** Returns the active `sse` Feature. */
export function getSseFeature(): ISseFeature {
  return activeSseFeature
}

/** Replaces the active `sse` Feature (for example a test transport or a custom client). */
export function setSseFeature(feature: ISseFeature): void {
  activeSseFeature = feature
}
