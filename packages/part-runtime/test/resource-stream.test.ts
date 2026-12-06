/**
 * `ResourceStream` keeps one server-sent event stream per resource operation: it folds events into
 * a snapshot, opens on the first subscriber and closes after the last, reconnects with backoff and
 * `Last-Event-ID`, reports coded errors without request or event contents, and invalidates tagged
 * reads once per chunk with real events and once after each reopen.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  addHttpInterceptor,
  clearHttpInterceptors,
  fetchSse,
  onRuntimeError,
  registerResourceTags,
  ResourceRead,
  ResourceStream,
  setSseFeature,
  unregisterResourceTags,
  type ICodedError,
  type IHttpInterceptorRequest,
  type IRawSseEvent,
  type IResourceStreamOptions,
  type ISseFeature,
  type ISseOutcome,
  type ISseSink,
  type IStreamEvent,
  type IStreamOpContext,
  type IStreamRequest
} from '../src/index.ts'

/** One connection the fake transport was asked to open. */
type IConnection = {
  readonly request: IHttpInterceptorRequest
  readonly sink: ISseSink
  readonly signal: AbortSignal
}

/** Transport that records connections; the test drives each sink by hand. */
class FakeSse implements ISseFeature {
  /** Transport name. */
  readonly name = 'fake'
  /** Connections in open order. */
  readonly connections: IConnection[] = []

  /** Records the connection without doing any network work. */
  open(request: IHttpInterceptorRequest, sink: ISseSink, signal: AbortSignal): void {
    this.connections.push({ request, sink, signal })
  }

  /** The most recent connection. */
  get last(): IConnection {
    /** Latest entry. */
    const connection = this.connections.at(-1)
    if (connection === undefined) throw new Error('no connection opened')
    return connection
  }
}

/** Fake transport for the current test. */
let transport: FakeSse
/** Coded errors reported through the runtime error hook during the current test. */
let reported: ICodedError[]
/** Removes the error hook after the test. */
let offError: () => void

beforeEach(() => {
  vi.useFakeTimers()
  transport = new FakeSse()
  setSseFeature(transport)
  reported = []
  offError = onRuntimeError((error) => {
    reported.push(error as ICodedError)
  })
})

afterEach(() => {
  offError()
  clearHttpInterceptors()
  setSseFeature(fetchSse)
  vi.useRealTimers()
})

/** Lets pending promise work (open function, interceptors) run without moving the clock. */
async function flush(): Promise<void> {
  await vi.advanceTimersByTimeAsync(0)
}

/** Raw JSON event of type `message`. */
function raw(data: unknown, id?: string, type = 'message'): IRawSseEvent {
  return id === undefined
    ? { type, data: JSON.stringify(data) }
    : { type, id, data: JSON.stringify(data) }
}

/** Contexts the open function received, in call order. */
let opened: IStreamOpContext[]

/** Open function recording its context and answering a fixed request. */
function openEvents(ctx: IStreamOpContext): IStreamRequest {
  opened.push(ctx)
  return { url: '/orders/events', options: { headers: { 'X-Tenant': 'acme' } } }
}

beforeEach(() => {
  opened = []
})

/** Creates a stream over `openEvents` with `options`. */
function makeStream<T, P = unknown>(
  options: IResourceStreamOptions<T, P>,
  open: (ctx: IStreamOpContext) => IStreamRequest = openEvents
): ResourceStream<T, P> {
  return new ResourceStream<T, P>('orders.events', open, options)
}

/** Subscribes a counting listener; answers the count reader and the unsubscribe callback. */
function listen<T, P>(
  stream: ResourceStream<T, P>
): {
  readonly calls: () => number
  readonly off: () => void
} {
  /** Notifications received. */
  let count = 0
  /** Unsubscribe callback. */
  const off = stream.subscribe(() => {
    count += 1
  })
  return { calls: () => count, off }
}

describe('snapshot and folding', () => {
  it('follows connecting, open and ready, and appends keeping the newest maxItems', async () => {
    /** Stream under test. */
    const stream = makeStream<readonly IStreamEvent<{ n: number }>[], { n: number }>({
      fold: 'append',
      maxItems: 2
    })
    /** Subscription. */
    const sub = listen(stream)
    expect(stream.get()).toMatchObject({ status: 'loading', connection: { state: 'connecting' } })
    await flush()
    transport.last.sink.opened()
    expect(stream.get()).toMatchObject({ status: 'loading', connection: { state: 'open' } })
    expect(stream.get().data).toBeUndefined()
    transport.last.sink.events([raw({ n: 1 }, 'e1')])
    transport.last.sink.events([raw({ n: 2 }, 'e2')])
    transport.last.sink.events([raw({ n: 3 }, 'e3')])
    expect(stream.get()).toMatchObject({
      status: 'ready',
      connection: { state: 'open', lastEventId: 'e3' },
      data: [
        { type: 'message', id: 'e2', data: { n: 2 } },
        { type: 'message', id: 'e3', data: { n: 3 } }
      ]
    })
    sub.off()
    stream.dispose()
  })

  it('replaces with the latest payload, folds with a function and keeps text as text', async () => {
    /** Replace stream. */
    const replace = makeStream<{ n: number }, { n: number }>({ fold: 'replace' })
    /** Sum stream with a custom fold. */
    const sum = makeStream<number, { n: number }>({
      fold: (prev, event) => (prev ?? 0) + event.data.n
    })
    /** Text stream. */
    const text = makeStream<string, string>({ fold: 'replace', parse: 'text' })
    /** Subscriptions. */
    const offs = [replace, sum, text].map((s) => s.subscribe(() => {}))
    await flush()
    for (const [index, connection] of transport.connections.entries()) {
      connection.sink.opened()
      connection.sink.events(
        index === 2
          ? [{ type: 'message', data: 'not json' }]
          : [raw({ n: 1 }), raw({ n: 2 }), raw({ n: 3 })]
      )
    }
    expect(replace.get()).toMatchObject({ status: 'ready', data: { n: 3 } })
    expect(sum.get()).toMatchObject({ status: 'ready', data: 6 })
    expect(text.get()).toMatchObject({ status: 'ready', data: 'not json' })
    for (const off of offs) off()
  })

  it('notifies once per chunk with events, never for a heartbeat or filtered chunk', async () => {
    /** Stream receiving only `order` events. */
    const stream = makeStream<number, { n: number }>({
      fold: (prev, event) => (prev ?? 0) + event.data.n,
      events: ['order']
    })
    /** Subscription. */
    const sub = listen(stream)
    await flush()
    transport.last.sink.opened()
    /** Notifications before the chunks. */
    const before = sub.calls()
    transport.last.sink.events([
      raw({ n: 1 }, undefined, 'order'),
      raw({ n: 2 }, undefined, 'order'),
      raw({ n: 4 }, undefined, 'order')
    ])
    expect(sub.calls()).toBe(before + 1)
    transport.last.sink.events([])
    transport.last.sink.events([raw({ n: 100 }), raw({ n: 100 }, undefined, 'ping')])
    expect(sub.calls()).toBe(before + 1)
    expect(stream.get().data).toBe(7)
    sub.off()
  })
})

describe('subscriptions and closing', () => {
  it('opens once for several subscribers and closes on the next macrotask after the last', async () => {
    /** Stream under test. */
    const stream = makeStream<unknown>({ fold: 'replace' })
    /** First and second subscriptions. */
    const a = stream.subscribe(() => {})
    const b = stream.subscribe(() => {})
    await flush()
    expect(transport.connections).toHaveLength(1)
    a()
    b()
    expect(transport.last.signal.aborted).toBe(false)
    await flush()
    expect(transport.last.signal.aborted).toBe(true)
    expect(stream.get().connection?.state).toBe('closed')
  })

  it('keeps the connection when a subscriber returns before the close runs', async () => {
    /** Stream under test. */
    const stream = makeStream<unknown>({ fold: 'replace' })
    stream.subscribe(() => {})()
    /** StrictMode-style remount. */
    const again = stream.subscribe(() => {})
    await flush()
    await flush()
    expect(transport.connections).toHaveLength(1)
    expect(transport.last.signal.aborted).toBe(false)
    again()
  })

  it('drops late chunks and outcomes after close, and reopens with the last event id', async () => {
    /** Stream under test. */
    const stream = makeStream<{ n: number }, { n: number }>({ fold: 'replace' })
    /** First subscription. */
    const off = stream.subscribe(() => {})
    await flush()
    /** First connection. */
    const first = transport.last
    first.sink.opened()
    first.sink.events([raw({ n: 1 }, 'e1')])
    off()
    await flush()
    /** Snapshot right after close. */
    const closed = stream.get()
    first.sink.events([raw({ n: 2 }, 'e2')])
    first.sink.finished({ kind: 'fatal', error: new Error('late') })
    expect(stream.get()).toBe(closed)
    expect(closed).toMatchObject({
      status: 'ready',
      data: { n: 1 },
      connection: { state: 'closed' }
    })
    /** Second subscription. */
    const again = stream.subscribe(() => {})
    await flush()
    expect(transport.connections).toHaveLength(2)
    expect(opened.at(-1)).toEqual({ lastEventId: 'e1', attempt: 0 })
    expect(transport.last.request.options.headers).toMatchObject({ 'Last-Event-ID': 'e1' })
    again()
  })

  it('disposes once and does nothing the second time', async () => {
    /** Stream under test. */
    const stream = makeStream<unknown>({ fold: 'replace' })
    /** Notifications. */
    const sub = listen(stream)
    await flush()
    stream.dispose()
    expect(transport.last.signal.aborted).toBe(true)
    /** Notifications after the first dispose. */
    const calls = sub.calls()
    stream.dispose()
    transport.last.sink.finished({ kind: 'ended' })
    await vi.advanceTimersByTimeAsync(60_000)
    expect(transport.connections).toHaveLength(1)
    expect(sub.calls()).toBe(calls)
  })
})

/** Fails the latest connection with a retryable outcome. */
function failRetryable(retryAfterMs?: number): void {
  /** Outcome to send. */
  const outcome: ISseOutcome =
    retryAfterMs === undefined
      ? { kind: 'retryable', error: new Error('down') }
      : { kind: 'retryable', error: new Error('busy'), retryAfterMs }
  transport.last.sink.finished(outcome)
}

/** Asserts the next connection opens exactly after `waitMs`. */
async function expectReconnectAfter(waitMs: number): Promise<void> {
  /** Connections before waiting. */
  const count = transport.connections.length
  if (waitMs > 0) {
    await vi.advanceTimersByTimeAsync(waitMs - 1)
    expect(transport.connections, `still waiting before ${waitMs} ms`).toHaveLength(count)
  }
  await vi.advanceTimersByTimeAsync(1)
  expect(transport.connections, `reconnected after ${waitMs} ms`).toHaveLength(count + 1)
}

describe('reconnecting', () => {
  it('backs off 1000, 2000, 4000 ms, capped by maxMs', async () => {
    /** Uncapped stream. */
    const stream = makeStream<unknown>({ fold: 'replace' })
    /** Subscription. */
    const off = stream.subscribe(() => {})
    await flush()
    failRetryable()
    expect(stream.get().connection).toMatchObject({
      state: 'reconnecting',
      retryInMs: 1000,
      attempt: 1
    })
    await expectReconnectAfter(1000)
    failRetryable()
    await expectReconnectAfter(2000)
    failRetryable()
    await expectReconnectAfter(4000)
    off()
    await flush()
    /** Stream capped at 3000 ms. */
    const capped = makeStream<unknown>({ fold: 'replace', retry: { maxMs: 3000 } })
    /** Subscription of the capped stream. */
    const offCapped = capped.subscribe(() => {})
    await flush()
    failRetryable()
    await expectReconnectAfter(1000)
    failRetryable()
    await expectReconnectAfter(2000)
    failRetryable()
    await expectReconnectAfter(3000)
    offCapped()
  })

  it('reconnects at once after a connection that got data, with Last-Event-ID seen by interceptors', async () => {
    /** Headers each request interceptor saw. */
    const seen: (Readonly<Record<string, string>> | undefined)[] = []
    addHttpInterceptor({
      stage: 'request',
      run: (req) => {
        seen.push(req.options.headers)
        return req
      }
    })
    /** Stream under test. */
    const stream = makeStream<unknown>({ fold: 'replace' })
    /** Subscription. */
    const off = stream.subscribe(() => {})
    await flush()
    transport.last.sink.opened()
    transport.last.sink.events([raw({ n: 1 }, 'e9')])
    failRetryable()
    await flush()
    expect(transport.connections).toHaveLength(2)
    expect(transport.last.request.options.headers).toMatchObject({
      'X-Tenant': 'acme',
      'Last-Event-ID': 'e9'
    })
    expect(seen.at(-1)).toMatchObject({ 'Last-Event-ID': 'e9' })
    expect(opened.at(-1)).toEqual({ lastEventId: 'e9', attempt: 0 })
    // The counter was reset: the next plain failure waits the initial delay again.
    failRetryable()
    await expectReconnectAfter(1000)
    off()
  })

  it('uses retry: and Retry-After, and reconnects after ended', async () => {
    /** Stream under test. */
    const stream = makeStream<unknown>({ fold: 'replace' })
    /** Subscription. */
    const off = stream.subscribe(() => {})
    await flush()
    transport.last.sink.events([], 250)
    transport.last.sink.finished({ kind: 'ended' })
    await flush()
    expect(transport.connections).toHaveLength(2)
    failRetryable()
    await expectReconnectAfter(250)
    failRetryable()
    await expectReconnectAfter(500)
    failRetryable(3000)
    await expectReconnectAfter(3000)
    transport.last.sink.opened()
    transport.last.sink.finished({ kind: 'ended' })
    await expectReconnectAfter(250 * 2 ** 3)
    off()
  })

  it('ignores retry: 0 so failures still back off from the initial delay', async () => {
    /** Stream under test. */
    const stream = makeStream<unknown>({ fold: 'replace' })
    /** Subscription. */
    const off = stream.subscribe(() => {})
    await flush()
    transport.last.sink.events([], 0)
    transport.last.sink.finished({ kind: 'ended' })
    await flush()
    failRetryable()
    await expectReconnectAfter(1000)
    off()
  })

  it('never exhausts on heartbeat-only connections, and grows the wait for empty ones', async () => {
    /** Stream allowing two failures. */
    const stream = makeStream<unknown>({ fold: 'replace', retry: { maxAttempts: 2 } })
    /** Subscription. */
    const off = stream.subscribe(() => {})
    await flush()
    for (let round = 0; round < 5; round += 1) {
      transport.last.sink.opened()
      transport.last.sink.events([])
      transport.last.sink.finished({ kind: 'ended' })
      await flush()
    }
    expect(transport.connections).toHaveLength(6)
    expect(stream.get().status).toBe('loading')
    off()
    await flush()
    /** Stream whose server answers 200 and closes without sending anything. */
    const empty = makeStream<unknown>({ fold: 'replace' })
    /** Subscription of the second stream. */
    const offEmpty = empty.subscribe(() => {})
    await flush()
    transport.last.sink.opened()
    transport.last.sink.finished({ kind: 'ended' })
    await expectReconnectAfter(1000)
    transport.last.sink.opened()
    transport.last.sink.finished({ kind: 'ended' })
    await expectReconnectAfter(2000)
    offEmpty()
  })

  it('stops with STREAM_RETRY_EXHAUSTED after maxAttempts connections', async () => {
    /** Stream allowing two failures. */
    const stream = makeStream<unknown>({ fold: 'replace', retry: { maxAttempts: 2 } })
    /** Subscription. */
    const off = stream.subscribe(() => {})
    await flush()
    failRetryable()
    await vi.advanceTimersByTimeAsync(1000)
    /** Last connection error. */
    const last = new Error('still down')
    transport.last.sink.finished({ kind: 'retryable', error: last })
    await vi.advanceTimersByTimeAsync(60_000)
    expect(transport.connections).toHaveLength(2)
    /** Final snapshot. */
    const snapshot = stream.get()
    expect(snapshot.status).toBe('error')
    expect(snapshot.connection?.state).toBe('closed')
    expect(snapshot.error).toMatchObject({ source: 'part.runtime', code: 'STREAM_RETRY_EXHAUSTED' })
    expect(snapshot.error?.cause).toBe(last)
    off()
  })
})

describe('final outcomes and event failures', () => {
  it('closes quietly on stopped', async () => {
    /** Stream under test. */
    const stream = makeStream<unknown>({ fold: 'replace' })
    /** Subscription. */
    const off = stream.subscribe(() => {})
    await flush()
    transport.last.sink.finished({ kind: 'stopped' })
    await vi.advanceTimersByTimeAsync(60_000)
    expect(transport.connections).toHaveLength(1)
    expect(stream.get()).toMatchObject({ status: 'loading', connection: { state: 'closed' } })
    expect(stream.get().error).toBeUndefined()
    off()
  })

  it('fails with STREAM_CONNECT_FAILED on fatal, open function and interceptor errors', async () => {
    /** Native failure of the fatal outcome. */
    const fatal = new Error('forbidden')
    /** Stream receiving a fatal outcome. */
    const stream = makeStream<unknown>({ fold: 'replace' })
    stream.subscribe(() => {})
    await flush()
    transport.last.sink.finished({ kind: 'fatal', error: fatal })
    expect(stream.get().status).toBe('error')
    expect(stream.get().connection?.state).toBe('closed')
    expect(stream.get().error).toMatchObject({ code: 'STREAM_CONNECT_FAILED' })
    expect(stream.get().error?.cause).toBe(fatal)

    /** Error thrown by the open function. */
    const openError = new Error('no token')
    /** Stream whose open function throws. */
    const broken = makeStream<unknown>({ fold: 'replace' }, () => {
      throw openError
    })
    broken.subscribe(() => {})
    await flush()
    expect(broken.get().error).toMatchObject({ code: 'STREAM_CONNECT_FAILED' })
    expect(broken.get().error?.cause).toBe(openError)

    /** Error thrown by a request interceptor. */
    const interceptorError = new Error('refused')
    addHttpInterceptor({
      stage: 'request',
      run: () => {
        throw interceptorError
      }
    })
    /** Stream stopped by the interceptor. */
    const intercepted = makeStream<unknown>({ fold: 'replace' })
    intercepted.subscribe(() => {})
    await flush()
    expect(intercepted.get().error).toMatchObject({ code: 'STREAM_CONNECT_FAILED' })
    expect(intercepted.get().error?.cause).toBe(interceptorError)
    expect(transport.connections).toHaveLength(1)
  })

  it('skips a bad JSON event and keeps data when the fold throws, without disconnecting', async () => {
    /** Stream whose fold refuses n = 2. */
    const stream = makeStream<number, { n: number }>({
      fold: (prev, event) => {
        if (event.data.n === 2) throw new RangeError('two')
        return (prev ?? 0) + event.data.n
      }
    })
    /** Subscription. */
    const off = stream.subscribe(() => {})
    await flush()
    transport.last.sink.opened()
    transport.last.sink.events([{ type: 'message', data: '{bad' }, raw({ n: 1 })])
    expect(stream.get().data).toBe(1)
    expect(reported[0]).toMatchObject({ code: 'STREAM_EVENT_PARSE_FAILED' })
    expect(reported[0]?.cause).toBeInstanceOf(SyntaxError)
    transport.last.sink.events([raw({ n: 2 })])
    expect(stream.get().data).toBe(1)
    expect(reported[1]).toMatchObject({ code: 'STREAM_FOLD_FAILED' })
    expect(reported[1]?.cause).toBeInstanceOf(RangeError)
    transport.last.sink.events([raw({ n: 4 })])
    expect(stream.get().data).toBe(5)
    expect(transport.last.signal.aborted).toBe(false)
    off()
  })

  it('never puts the URL, headers, event data or event ids into the new error messages', async () => {
    /** Marker placed in every request and event field. */
    const SECRET = 'SENTINEL-7f3a'
    /** Open function carrying the marker in URL and headers. */
    const open = (): IStreamRequest => ({
      url: `https://api.test/${SECRET}`,
      options: { headers: { Authorization: SECRET } }
    })
    /** Stream whose fold throws on a marked payload. */
    const stream = makeStream<unknown, { s: string }>(
      {
        fold: (_prev, event) => {
          if (event.data.s === SECRET) throw new Error(SECRET)
          return event.data
        },
        retry: { maxAttempts: 1 }
      },
      open
    )
    /** Subscription. */
    const off = stream.subscribe(() => {})
    await flush()
    transport.last.sink.events([
      { type: 'message', id: SECRET, data: `{${SECRET}` },
      { type: 'message', id: SECRET, data: JSON.stringify({ s: SECRET }) }
    ])
    transport.last.sink.finished({ kind: 'fatal', error: new Error(SECRET) })
    /** Stream exhausted after one failure. */
    const exhausted = makeStream<unknown>({ fold: 'replace', retry: { maxAttempts: 1 } }, open)
    exhausted.subscribe(() => {})
    await flush()
    transport.last.sink.finished({ kind: 'retryable', error: new Error(SECRET) })
    /** Every new stream error seen. */
    const errors = [...reported, stream.get().error, exhausted.get().error]
    expect(errors.map((e) => (e as ICodedError | undefined)?.code)).toEqual([
      'STREAM_EVENT_PARSE_FAILED',
      'STREAM_FOLD_FAILED',
      'STREAM_CONNECT_FAILED',
      'STREAM_RETRY_EXHAUSTED'
    ])
    for (const error of errors) {
      expect(error?.message).toContain('orders.events')
      expect(error?.message).not.toContain(SECRET)
    }
    off()
  })
})

describe('tag invalidation', () => {
  /** Loads performed by the tagged read. */
  let loads: number
  /** Read tagged `orders`. */
  let list: ResourceRead<number>

  beforeEach(async () => {
    loads = 0
    list = new ResourceRead<number>('orders.list', async () => {
      loads += 1
      return loads
    })
    registerResourceTags(list as ResourceRead<unknown>, ['orders'])
    list.ensure()
    await flush()
  })

  afterEach(() => {
    unregisterResourceTags(list as ResourceRead<unknown>, ['orders'])
  })

  it('reloads once per chunk with real events and never for heartbeats or dropped events', async () => {
    /** Stream receiving `order` events. */
    const stream = makeStream<unknown>({
      fold: 'replace',
      events: ['order'],
      invalidatesTags: ['orders']
    })
    /** Subscription. */
    const off = stream.subscribe(() => {})
    await flush()
    transport.last.sink.opened()
    await flush()
    expect(loads).toBe(1)
    transport.last.sink.events([raw(1, undefined, 'order'), raw(2, undefined, 'order')])
    await flush()
    expect(loads).toBe(2)
    transport.last.sink.events([])
    transport.last.sink.events([raw(3, undefined, 'message')])
    transport.last.sink.events([{ type: 'order', data: '{bad' }])
    await flush()
    expect(loads).toBe(2)
    off()
  })

  it('reloads once on the first opened after reconnecting and after reopening', async () => {
    /** Stream under test. */
    const stream = makeStream<unknown>({ fold: 'replace', invalidatesTags: ['orders'] })
    /** First subscription. */
    const off = stream.subscribe(() => {})
    await flush()
    transport.last.sink.opened()
    transport.last.sink.events([raw(1, 'e1')])
    await flush()
    expect(loads).toBe(2)
    failRetryable()
    await flush()
    transport.last.sink.opened()
    await flush()
    expect(loads).toBe(3)
    transport.last.sink.opened()
    await flush()
    expect(loads).toBe(3)
    off()
    await flush()
    /** Second subscription after close. */
    const again = stream.subscribe(() => {})
    await flush()
    transport.last.sink.opened()
    await flush()
    expect(loads).toBe(4)
    again()
  })
})
