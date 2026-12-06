/**
 * The `browserWebSocket` transport drives the stream sink: `opened` when the socket opens, one
 * `events` batch per text message, and one `finished` outcome by close code (normal close ends,
 * protocol and policy codes are fatal, everything else is retryable). Aborting closes the socket
 * with 1000 and silences later callbacks; `http(s)` addresses become `ws(s)`.
 */
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import {
  browserWebSocket,
  type IRawSseEvent,
  type ISseOutcome,
  type ISseSink
} from '../src/index.ts'

/** Fake socket recording its construction and the frames it was asked to send. */
class FakeSocket extends EventTarget {
  /** Every socket constructed in the current test. */
  static readonly all: FakeSocket[] = []
  /** Address given to the constructor. */
  readonly url: string
  /** Sub-protocols given to the constructor. */
  readonly protocols: readonly string[]
  /** Frames sent. */
  readonly sent: string[] = []
  /** Close code passed to `close`, when called. */
  closedWith: number | undefined

  /** Records the socket. */
  constructor(url: string, protocols?: string | string[]) {
    super()
    this.url = url
    this.protocols = protocols === undefined ? [] : [protocols].flat()
    FakeSocket.all.push(this)
  }

  /** Records one frame. */
  send(text: string): void {
    this.sent.push(text)
  }

  /** Records the close call. */
  close(code?: number): void {
    this.closedWith = code
  }

  /** Fires `open`. */
  fireOpen(): void {
    this.dispatchEvent(new Event('open'))
  }

  /** Fires one text message. */
  fireMessage(data: string): void {
    this.dispatchEvent(new MessageEvent('message', { data }))
  }

  /** Fires `close` with `code`. */
  fireClose(code: number): void {
    this.dispatchEvent(Object.assign(new Event('close'), { code, reason: '', wasClean: true }))
  }

  /** Fires `error`. */
  fireError(): void {
    this.dispatchEvent(new Event('error'))
  }
}

/** Sink recording every callback. */
class RecordingSink implements ISseSink {
  /** Times `opened` was called. */
  opens = 0
  /** Batches received. */
  readonly batches: (readonly IRawSseEvent[])[] = []
  /** Outcomes received. */
  readonly outcomes: ISseOutcome[] = []

  /** Counts an open. */
  opened(): void {
    this.opens += 1
  }

  /** Records a batch. */
  events(batch: readonly IRawSseEvent[]): void {
    this.batches.push(batch)
  }

  /** Records an outcome. */
  finished(outcome: ISseOutcome): void {
    this.outcomes.push(outcome)
  }
}

/** Native `WebSocket` before the test. */
const nativeSocket = globalThis.WebSocket

beforeEach(() => {
  FakeSocket.all.length = 0
  globalThis.WebSocket = FakeSocket as unknown as typeof WebSocket
})

afterEach(() => {
  globalThis.WebSocket = nativeSocket
})

/** Opens one connection to `url` and returns its socket, sink and abort handle. */
function connect(url = 'http://127.0.0.1:4100/notes', protocols: readonly string[] = []) {
  /** Recording sink. */
  const sink = new RecordingSink()
  /** Abort handle. */
  const controller = new AbortController()
  /** Channel the transport returned. */
  const channel = browserWebSocket.open({ url, protocols }, sink, controller.signal)
  return { socket: FakeSocket.all.at(-1) as FakeSocket, sink, controller, channel }
}

describe('browserWebSocket', () => {
  it('opens a ws address with the protocols and reports open and each message', () => {
    const { socket, sink, channel } = connect('https://example.test/notes', ['ops-notes.v1'])
    expect(socket.url).toBe('wss://example.test/notes')
    expect(socket.protocols).toEqual(['ops-notes.v1'])
    socket.fireOpen()
    socket.fireMessage('{"n":1}')
    socket.fireMessage('{"n":2}')
    expect(sink.opens).toBe(1)
    expect(sink.batches).toEqual([
      [{ type: 'message', data: '{"n":1}' }],
      [{ type: 'message', data: '{"n":2}' }]
    ])
    channel.send('hello')
    expect(socket.sent).toEqual(['hello'])
  })

  it.each([
    [1000, 'ended'],
    [1001, 'ended'],
    [1008, 'fatal'],
    [4403, 'fatal'],
    [1006, 'retryable'],
    [1011, 'retryable']
  ])('maps close code %i to %s', (code, kind) => {
    const { socket, sink } = connect()
    socket.fireOpen()
    socket.fireClose(code)
    expect(sink.outcomes.map((o) => o.kind)).toEqual([kind])
  })

  it('reports an error before open as one retryable outcome', () => {
    const { socket, sink } = connect()
    socket.fireError()
    socket.fireClose(1006)
    expect(sink.outcomes.map((o) => o.kind)).toEqual(['retryable'])
    expect(sink.opens).toBe(0)
  })

  it('closes with 1000 on abort and reports nothing afterwards', () => {
    const { socket, sink, controller } = connect()
    socket.fireOpen()
    controller.abort()
    expect(socket.closedWith).toBe(1000)
    socket.fireMessage('{"late":true}')
    socket.fireClose(1000)
    expect(sink.batches).toEqual([])
    expect(sink.outcomes).toEqual([])
  })
})
