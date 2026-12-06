/**
 * The Demo order event stream: `GET /demo/admin/orders/events` pushes one `order` event per order
 * that advances, uncached; a reconnect that sends `Last-Event-ID` of this start gets the events it
 * missed, one from another start gets none; the browser may send `Last-Event-ID` across origins;
 * and a service with an open stream still stops on SIGTERM.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { removeData, startCatalog, type ICatalog } from './support.ts'

/** Console origin the dev service trusts. */
const CONSOLE = 'http://localhost:5176'
/** Dev service without Demo seeding. */
let dev: ICatalog

beforeAll(async () => {
  dev = await startCatalog(['--dev', '--no-seed-demo', '--allow-origin', CONSOLE])
}, 60_000)

afterAll(async () => {
  await dev?.stop()
  if (dev !== undefined) removeData(dev)
})

/** One parsed server-sent event. */
type IEvent = { readonly id: string; readonly event: string; readonly data: string }

/** Open event stream: its reader and the text read but not parsed yet. */
type IStream = {
  /** Reader of the response body, typed by the one call the test makes. */
  readonly reader: { read(): Promise<{ readonly done: boolean; readonly value?: Uint8Array }> }
  readonly abort: AbortController
  readonly headers: Headers
  pending: string
}

/** Opens the event stream of `catalog`, sending `lastEventId` when given. */
async function openEvents(catalog: ICatalog, lastEventId?: string): Promise<IStream> {
  /** Cancels the request when the test is done with it. */
  const abort = new AbortController()
  /** Stream response. */
  const res = await fetch(`${catalog.url}/demo/admin/orders/events`, {
    signal: abort.signal,
    headers: lastEventId === undefined ? {} : { 'last-event-id': lastEventId }
  })
  expect(res.status).toBe(200)
  return {
    reader: (res.body as ReadableStream<Uint8Array>).getReader(),
    abort,
    headers: res.headers,
    pending: ''
  }
}

/** Parses one event block; undefined for a block holding only comments. */
function parseBlock(block: string): IEvent | undefined {
  /** Field values by name. */
  const fields = new Map<string, string>()
  for (const line of block.split('\n')) {
    if (line.startsWith(':') || !line.includes(':')) continue
    fields.set(line.slice(0, line.indexOf(':')), line.slice(line.indexOf(':') + 1).trimStart())
  }
  if (!fields.has('data')) return undefined
  return {
    id: fields.get('id') ?? '',
    event: fields.get('event') ?? '',
    data: fields.get('data') ?? ''
  }
}

/** Reads `stream` until it has `count` events. */
async function readEvents(stream: IStream, count: number): Promise<IEvent[]> {
  /** Events read so far. */
  const events: IEvent[] = []
  /** Decodes chunks across boundaries. */
  const decoder = new TextDecoder()
  while (events.length < count) {
    /** Next block end in the text read so far. */
    const end = stream.pending.indexOf('\n\n')
    if (end >= 0) {
      /** Parsed block. */
      const event = parseBlock(stream.pending.slice(0, end))
      stream.pending = stream.pending.slice(end + 2)
      if (event !== undefined) events.push(event)
      continue
    }
    /** Next chunk. */
    const chunk = await stream.reader.read()
    if (chunk.done) throw new Error(`stream ended after ${events.length} events`)
    stream.pending += decoder.decode(chunk.value, { stream: true })
  }
  return events
}

/** Ids of the first `count` orders that can still advance. */
async function advanceableOrders(catalog: ICatalog, count: number): Promise<string[]> {
  /** First page of orders. */
  const res = await fetch(`${catalog.url}/demo/admin/orders?pageSize=40`)
  /** Orders of the page. */
  const items = ((await res.json()) as { items: { id: string; status: string; locked: boolean }[] })
    .items
  return items
    .filter((order) => !order.locked && order.status !== 'delivered')
    .slice(0, count)
    .map((order) => order.id)
}

/** Advances order `id` and returns its new status. */
async function advance(catalog: ICatalog, id: string): Promise<string> {
  /** Advance answer. */
  const res = await fetch(`${catalog.url}/demo/admin/orders/${id}/advance`, { method: 'POST' })
  return ((await res.json()) as { order: { status: string } }).order.status
}

describe('Demo order events', () => {
  it('push one uncached order event per advanced order', async () => {
    /** Open stream. */
    const stream = await openEvents(dev)
    expect(stream.headers.get('content-type')).toContain('text/event-stream')
    expect(stream.headers.get('cache-control')).toBe('no-cache')
    const [id] = await advanceableOrders(dev, 1)
    /** New status of the order. */
    const status = await advance(dev, id as string)
    const [event] = await readEvents(stream, 1)
    stream.abort.abort()
    expect(event?.event).toBe('order')
    expect(event?.id).toMatch(/^[A-Za-z0-9]+-\d+$/)
    expect(JSON.parse(event?.data ?? '{}')).toEqual(expect.objectContaining({ id, status }))
  })

  it('replay the events after Last-Event-ID of this start, none for another start', async () => {
    const [first, second, third] = await advanceableOrders(dev, 3)
    /** Stream that sees the next two events. */
    const watcher = await openEvents(dev)
    await advance(dev, first as string)
    await advance(dev, second as string)
    const [e1, e2] = await readEvents(watcher, 2)
    watcher.abort.abort()
    /** Reconnect after the first event: the second is replayed. */
    const resumed = await openEvents(dev, e1?.id)
    const [replayed] = await readEvents(resumed, 1)
    resumed.abort.abort()
    expect(replayed?.id).toBe(e2?.id)
    /** Reconnect with an id of another start: nothing is replayed, new events still arrive. */
    const foreign = await openEvents(dev, 'otherboot-1')
    await advance(dev, third as string)
    const [fresh] = await readEvents(foreign, 1)
    foreign.abort.abort()
    expect(JSON.parse(fresh?.data ?? '{}')).toEqual(expect.objectContaining({ id: third }))
  })

  it('let a trusted origin send Last-Event-ID, named in the allowed headers', async () => {
    /** Preflight answer. */
    const res = await fetch(`${dev.url}/demo/admin/orders/events`, {
      method: 'OPTIONS',
      headers: {
        origin: CONSOLE,
        'access-control-request-method': 'GET',
        'access-control-request-headers': 'last-event-id'
      }
    })
    /** Allowed request headers, lower case. */
    const allowed = (res.headers.get('access-control-allow-headers') ?? '')
      .toLowerCase()
      .split(/,\s*/)
    expect(allowed).toContain('last-event-id')
    expect(allowed).not.toContain('*')
  })

  it('stop on SIGTERM while a stream is open', async () => {
    /** Service only for this case. */
    const own = await startCatalog(['--dev', '--no-seed-demo'])
    try {
      /** Open stream. */
      const stream = await openEvents(own)
      own.child.kill('SIGTERM')
      /** Exit code, or `timeout` when the service hangs. */
      const exited = await Promise.race([
        new Promise((resolve) => own.child.once('exit', resolve)),
        new Promise((resolve) => setTimeout(resolve, 5000, 'timeout'))
      ])
      stream.abort.abort()
      expect(exited).not.toBe('timeout')
    } finally {
      own.child.kill('SIGKILL')
      removeData(own)
    }
  }, 20_000)
})
