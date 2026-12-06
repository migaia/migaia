/**
 * Server-sent events: the parser turns bytes into events by the WHATWG rules whatever the network
 * chunking is, and the default `fetchSse` transport reports each connection as one outcome
 * (`ended`, `stopped`, `retryable` or `fatal`) that the stream resource acts on.
 */
import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  fetchSse,
  ResourceStream,
  setSseFeature,
  SseParser,
  type IHttpInterceptorRequest,
  type IRawSseEvent,
  type ISseFeature,
  type ISseOutcome,
  type ISseSink
} from '../src/index.ts'

afterEach(() => {
  setSseFeature(fetchSse)
  vi.unstubAllGlobals()
})

/**
 * Stream that exercises every parser rule: BOM, comments, `event`, `id`, multi-line `data`, the
 * three line endings, an `id` with NUL, bad and good `retry`, an event without data and an
 * unfinished event at the end.
 */
const STREAM =
  '﻿: hello\n' +
  'event: order\nid: 1\ndata: {"a":1}\n\n' +
  'data: 中文\ndata:second\r\n\r' +
  'id: bad\u0000id\ndata: x\r\r' +
  'retry: abc\nretry: 250\n\n' +
  'event: ping\n\n' +
  'data: unfinished\n'

/** Events the stream above must produce, in order. */
const EXPECTED: readonly IRawSseEvent[] = [
  { type: 'order', id: '1', data: '{"a":1}' },
  { type: 'message', id: '1', data: '中文\nsecond' },
  { type: 'message', id: '1', data: 'x' }
]

/** Result of feeding a byte stream through one parser. */
type IParsed = { readonly events: readonly IRawSseEvent[]; readonly retryMs?: number }

/** Feeds `chunks` to a fresh parser and collects every event and the last `retry` value. */
function parseChunks(chunks: readonly Uint8Array[]): IParsed {
  /** Parser under test. */
  const parser = new SseParser()
  /** Events collected across chunks. */
  const events: IRawSseEvent[] = []
  /** Last valid `retry:` value seen. */
  let retryMs: number | undefined
  for (const chunk of chunks) {
    /** Result of this chunk. */
    const result = parser.push(chunk)
    events.push(...result.events)
    if (result.retryMs !== undefined) retryMs = result.retryMs
  }
  parser.end()
  return retryMs === undefined ? { events } : { events, retryMs }
}

/** Splits `bytes` into chunks whose sizes come from a fixed pseudo-random sequence. */
function randomChunks(bytes: Uint8Array): Uint8Array[] {
  /** Chunks produced. */
  const chunks: Uint8Array[] = []
  /** Linear congruential state; fixed seed keeps the split reproducible. */
  let state = 7
  for (let start = 0; start < bytes.length;) {
    state = (state * 1103515245 + 12345) % 2147483648
    /** Size of the next chunk, 1 to 7 bytes. */
    const size = 1 + (state % 7)
    chunks.push(bytes.subarray(start, start + size))
    start += size
  }
  return chunks
}

describe('SseParser', () => {
  /** UTF-8 bytes of the test stream. */
  const bytes = new TextEncoder().encode(STREAM)

  it('gives the same events for byte, whole and random chunking', () => {
    /** One chunk per byte, which also splits the Chinese characters and the CRLF. */
    const perByte = parseChunks(Array.from(bytes, (_, i) => bytes.subarray(i, i + 1)))
    /** One chunk for the whole stream. */
    const whole = parseChunks([bytes])
    /** Pseudo-random chunk sizes. */
    const random = parseChunks(randomChunks(bytes))
    expect(whole).toEqual({ events: EXPECTED, retryMs: 250 })
    expect(perByte).toEqual(whole)
    expect(random).toEqual(whole)
  })

  it('answers an empty batch for a chunk with only a comment', () => {
    /** Parser under test. */
    const parser = new SseParser()
    expect(parser.push(new TextEncoder().encode(': heartbeat\n'))).toEqual({ events: [] })
  })

  it('leaves the id off an event when no id was ever set', () => {
    /** Parser under test. */
    const parser = new SseParser()
    expect(parser.push(new TextEncoder().encode('data: plain\n\n')).events).toEqual([
      { type: 'message', data: 'plain' }
    ])
  })
})

/** Everything a sink received during one connection. */
type IRecord = {
  opened: number
  readonly batches: (readonly IRawSseEvent[])[]
  readonly outcomes: ISseOutcome[]
}

/** Sink that records every callback. */
class RecordingSink implements ISseSink {
  /** Calls received so far. */
  readonly record: IRecord = { opened: 0, batches: [], outcomes: [] }

  /** Counts a successful response. */
  opened(): void {
    this.record.opened += 1
  }

  /** Records one chunk's events. */
  events(batch: readonly IRawSseEvent[]): void {
    this.record.batches.push(batch)
  }

  /** Records the connection outcome. */
  finished(outcome: ISseOutcome): void {
    this.record.outcomes.push(outcome)
  }
}

/** Builds a fetch `Response` whose body streams `chunks`. */
function sseResponse(
  chunks: readonly string[],
  init: { readonly status?: number; readonly headers?: Record<string, string> } = {}
): Response {
  /** Encoder for the body chunks. */
  const encoder = new TextEncoder()
  /** Body stream emitting each chunk separately. */
  const body =
    init.status === 204
      ? null
      : new ReadableStream<Uint8Array>({
          start(controller) {
            for (const chunk of chunks) controller.enqueue(encoder.encode(chunk))
            controller.close()
          }
        })
  return new Response(body, {
    status: init.status ?? 200,
    headers: init.headers ?? { 'content-type': 'text/event-stream; charset=utf-8' }
  })
}

/** Opens `request` with `fetchSse` and waits until the outcome arrives. */
async function runFetchSse(request: IHttpInterceptorRequest): Promise<IRecord> {
  /** Sink collecting the callbacks. */
  const sink = new RecordingSink()
  fetchSse.open(request, sink, new AbortController().signal)
  await vi.waitFor(() => expect(sink.record.outcomes).toHaveLength(1))
  return sink.record
}

/** Request used by the transport tests. */
const REQUEST: IHttpInterceptorRequest = {
  url: 'https://api.test/events',
  options: { headers: { 'Last-Event-ID': '7' } }
}

describe('fetchSse', () => {
  it('reports each chunk, comment-only chunks too, then ended', async () => {
    /** Fetch stub answering a two-chunk stream. */
    const fetchStub = vi.fn(async () => sseResponse(['data: a\n\n', ': hb\n']))
    vi.stubGlobal('fetch', fetchStub)
    /** Callbacks received. */
    const record = await runFetchSse(REQUEST)
    expect(record.opened).toBe(1)
    expect(record.batches).toEqual([[{ type: 'message', data: 'a' }], []])
    expect(record.outcomes).toEqual([{ kind: 'ended' }])
    /** Init passed to fetch. */
    const init = (fetchStub.mock.calls[0] as unknown as [string, RequestInit])[1]
    expect(fetchStub.mock.calls[0]?.[0]).toBe('https://api.test/events')
    expect(new Headers(init.headers).get('last-event-id')).toBe('7')
    expect(new Headers(init.headers).get('accept')).toBe('text/event-stream')
  })

  it('answers stopped for 204', async () => {
    vi.stubGlobal('fetch', async () => sseResponse([], { status: 204 }))
    expect((await runFetchSse(REQUEST)).outcomes).toEqual([{ kind: 'stopped' }])
  })

  it('answers retryable for 500, 408 and 429, with Retry-After on 429', async () => {
    for (const status of [500, 408] as const) {
      vi.stubGlobal('fetch', async () => sseResponse([], { status }))
      /** Callbacks for this status. */
      const record = await runFetchSse(REQUEST)
      expect(record.opened, String(status)).toBe(0)
      expect(record.outcomes[0], String(status)).toMatchObject({ kind: 'retryable' })
      expect(record.outcomes[0], String(status)).not.toHaveProperty('retryAfterMs')
    }
    vi.stubGlobal('fetch', async () =>
      sseResponse([], { status: 429, headers: { 'retry-after': '3' } })
    )
    expect((await runFetchSse(REQUEST)).outcomes[0]).toMatchObject({
      kind: 'retryable',
      retryAfterMs: 3000
    })
  })

  it('answers fatal for 403, a wrong content type and a non-string body', async () => {
    vi.stubGlobal('fetch', async () => sseResponse([], { status: 403 }))
    expect((await runFetchSse(REQUEST)).outcomes[0]).toMatchObject({ kind: 'fatal' })
    vi.stubGlobal('fetch', async () =>
      sseResponse(['<html>'], { headers: { 'content-type': 'text/html' } })
    )
    /** Callbacks for the HTML answer. */
    const html = await runFetchSse(REQUEST)
    expect(html.opened).toBe(0)
    expect(html.outcomes[0]).toMatchObject({ kind: 'fatal' })
    /** Fetch stub that must not be reached. */
    const unreached = vi.fn(async () => sseResponse([]))
    vi.stubGlobal('fetch', unreached)
    expect(
      (
        await runFetchSse({
          url: REQUEST.url,
          options: { method: 'POST', body: new Blob(['x']) }
        })
      ).outcomes[0]
    ).toMatchObject({ kind: 'fatal' })
    expect(unreached).not.toHaveBeenCalled()
  })

  it('answers retryable with the native error for a network failure', async () => {
    /** Network failure thrown by fetch. */
    const failure = new TypeError('network down')
    vi.stubGlobal('fetch', async () => {
      throw failure
    })
    expect((await runFetchSse(REQUEST)).outcomes).toEqual([{ kind: 'retryable', error: failure }])
  })
})

describe('setSseFeature', () => {
  it('makes a stream resource connect through the replacement transport', async () => {
    /** Requests seen by the replacement transport. */
    const seen: string[] = []
    /** Replacement transport. */
    const fake: ISseFeature = {
      name: 'fake',
      open(request: IHttpInterceptorRequest, sink: ISseSink) {
        seen.push(request.url)
        sink.opened()
      }
    }
    setSseFeature(fake)
    /** Stream resource under test. */
    const stream = new ResourceStream<unknown, unknown>(
      'orders.events',
      () => ({ url: '/events', options: {} }),
      { fold: 'replace' }
    )
    /** Subscription keeping the stream open. */
    const off = stream.subscribe(() => {})
    await vi.waitFor(() => expect(seen).toEqual(['/events']))
    off()
    stream.dispose()
  })
})
