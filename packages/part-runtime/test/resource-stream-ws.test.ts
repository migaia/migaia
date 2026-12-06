/**
 * A `ResourceStream` with `transport: 'websocket'` uses the WebSocket transport without request
 * interceptors, folds messages like events, invalidates tagged reads once on every reopen (never on
 * the first open), and sends messages only while open: elsewhere `send` throws
 * `STREAM_SEND_UNAVAILABLE` as a `TypeError`.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  addHttpInterceptor,
  browserWebSocket,
  clearHttpInterceptors,
  CoreErrorCode,
  fetchSse,
  registerResourceTags,
  ResourceRead,
  ResourceStream,
  setSseFeature,
  setWsFeature,
  unregisterResourceTags,
  type ICodedError,
  type IResourceStreamOptions,
  type ISseFeature,
  type ISseSink,
  type IStreamEvent,
  type IWsChannel,
  type IWsFeature
} from '../src/index.ts'

/** One socket the fake transport was asked to open. */
type ISocket = {
  readonly url: string
  readonly protocols: readonly string[]
  readonly sink: ISseSink
  readonly signal: AbortSignal
  readonly sent: string[]
}

/** WebSocket transport that records connections and sent frames. */
class FakeWs implements IWsFeature {
  /** Transport name. */
  readonly name = 'fake-ws'
  /** Sockets in open order. */
  readonly sockets: ISocket[] = []

  /** Records the socket and returns a channel recording its frames. */
  open(
    request: { readonly url: string; readonly protocols: readonly string[] },
    sink: ISseSink,
    signal: AbortSignal
  ): IWsChannel {
    /** Recorded socket. */
    const socket: ISocket = { ...request, sink, signal, sent: [] }
    this.sockets.push(socket)
    return { send: (text) => socket.sent.push(text) }
  }

  /** The most recent socket. */
  get last(): ISocket {
    /** Latest entry. */
    const socket = this.sockets.at(-1)
    if (socket === undefined) throw new Error('no socket opened')
    return socket
  }
}

/** SSE transport that must stay unused by WebSocket streams. */
class UnusedSse implements ISseFeature {
  /** Transport name. */
  readonly name = 'unused'
  /** Connections opened. */
  opened = 0

  /** Counts the call. */
  open(): void {
    this.opened += 1
  }
}

/** WebSocket transport of the current test. */
let ws: FakeWs
/** SSE transport of the current test. */
let sse: UnusedSse

beforeEach(() => {
  vi.useFakeTimers()
  ws = new FakeWs()
  sse = new UnusedSse()
  setWsFeature(ws)
  setSseFeature(sse)
})

afterEach(() => {
  clearHttpInterceptors()
  setSseFeature(fetchSse)
  setWsFeature(browserWebSocket)
  vi.useRealTimers()
})

/** Lets pending promises and zero timers run. */
async function flush(): Promise<void> {
  await vi.advanceTimersByTimeAsync(0)
}

/** WebSocket stream of notes with `options` over the defaults. */
function makeStream<T>(
  options: Partial<IResourceStreamOptions<T, unknown>> = {}
): ResourceStream<T, unknown> {
  return new ResourceStream<T, unknown>(
    'ops.notes',
    () => ({ url: 'http://127.0.0.1:4100/notes', options: { headers: { a: 'b' } } }),
    { fold: 'replace', transport: 'websocket', protocols: ['ops.v1'], ...options }
  )
}

/** Code and native type of what `run` throws. */
function thrown(run: () => void): { readonly code?: string; readonly type: boolean } {
  try {
    run()
  } catch (error) {
    return { code: (error as ICodedError).code, type: error instanceof TypeError }
  }
  return { type: false }
}

describe('WebSocket stream resources', () => {
  it('connect through the WebSocket transport without request interceptors', async () => {
    /** Interceptor calls. */
    let intercepted = 0
    addHttpInterceptor({
      stage: 'request',
      run: (req) => {
        intercepted += 1
        return req
      }
    })
    /** Stream under test. */
    const stream = makeStream<readonly IStreamEvent<unknown>[]>({ fold: 'append', maxItems: 5 })
    /** Subscription. */
    const off = stream.subscribe(() => {})
    await flush()
    expect(ws.sockets).toHaveLength(1)
    expect(ws.last.url).toBe('http://127.0.0.1:4100/notes')
    expect(ws.last.protocols).toEqual(['ops.v1'])
    expect(sse.opened).toBe(0)
    expect(intercepted).toBe(0)
    ws.last.sink.opened()
    ws.last.sink.events([{ type: 'message', data: '{"n":1}' }])
    ws.last.sink.events([{ type: 'message', data: '{"n":2}' }])
    expect(stream.get().data?.map((e) => e.data)).toEqual([{ n: 1 }, { n: 2 }])
    expect(stream.get().connection?.state).toBe('open')
    off()
    stream.dispose()
  })

  it('invalidate tagged reads on every reopen but not on the first open', async () => {
    /** Loads of the tagged read. */
    let loads = 0
    /** Read tagged `notes`. */
    const list = new ResourceRead<number>('ops.list', async () => (loads += 1))
    registerResourceTags(list as ResourceRead<unknown>, ['notes'])
    list.ensure()
    await flush()
    /** Stream under test. */
    const stream = makeStream({ invalidatesTags: ['notes'] })
    /** Subscription. */
    const off = stream.subscribe(() => {})
    await flush()
    ws.last.sink.opened()
    await flush()
    expect(loads).toBe(1)
    ws.last.sink.finished({ kind: 'retryable', error: new Error('drop') })
    await vi.advanceTimersByTimeAsync(1000)
    expect(ws.sockets).toHaveLength(2)
    ws.last.sink.opened()
    await flush()
    expect(loads).toBe(2)
    off()
    stream.dispose()
    unregisterResourceTags(list as ResourceRead<unknown>, ['notes'])
  })

  it('send JSON while open and refuse to send otherwise', async () => {
    /** Stream under test. */
    const stream = makeStream()
    expect(thrown(() => stream.send({ text: 'early' }))).toEqual({
      code: CoreErrorCode.STREAM_SEND_UNAVAILABLE,
      type: true
    })
    /** Subscription. */
    const off = stream.subscribe(() => {})
    await flush()
    expect(thrown(() => stream.send({ text: 'connecting' })).code).toBe(
      CoreErrorCode.STREAM_SEND_UNAVAILABLE
    )
    ws.last.sink.opened()
    stream.send({ text: 'hi' })
    expect(ws.last.sent).toEqual(['{"text":"hi"}'])
    off()
    await flush()
    expect(thrown(() => stream.send({ text: 'closed' })).code).toBe(
      CoreErrorCode.STREAM_SEND_UNAVAILABLE
    )
    stream.dispose()
  })

  it('send text as is on a text stream and refuse anything else', async () => {
    /** Text stream. */
    const stream = makeStream<string>({ parse: 'text' })
    /** Subscription. */
    const off = stream.subscribe(() => {})
    await flush()
    ws.last.sink.opened()
    stream.send('plain')
    expect(ws.last.sent).toEqual(['plain'])
    expect(thrown(() => stream.send({ text: 'object' })).code).toBe(
      CoreErrorCode.STREAM_SEND_UNAVAILABLE
    )
    off()
    stream.dispose()
  })

  it('refuse to send on an SSE stream', async () => {
    /** SSE stream. */
    const stream = new ResourceStream<unknown, unknown>(
      'orders.events',
      () => ({ url: '/events', options: {} }),
      { fold: 'replace' }
    )
    expect(thrown(() => stream.send('x')).code).toBe(CoreErrorCode.STREAM_SEND_UNAVAILABLE)
    stream.dispose()
  })
})
