/**
 * The Demo order event stream (`GET /demo/admin/orders/events`): server-sent events, one `order`
 * event per order that advances. Event ids are `<start id>-<sequence>`; the last events stay in a
 * fixed ring so a client that reconnects with `Last-Event-ID` of this start gets the ones it
 * missed. An id of another start, or one already pushed out of the ring, gets nothing replayed: the
 * client reloads what it shows after it reconnects.
 */
import { DEMO_ADMIN_MOUNT, DEMO_ORDER_EVENTS, DemoAdminStream, DemoAdminText } from './text.ts'
import type { IMockOrder } from './types.ts'

/** Data of one `order` event: the order that advanced and its new status. */
export type IOrderEventData = {
  readonly id: string
  readonly orderNumber: string
  readonly status: IMockOrder['status']
  readonly at: string
}

/** One pushed event kept for replay. */
type IStoredEvent = { readonly seq: number; readonly frame: Uint8Array }

/** Path of the stream below the service root, for comparing with a request path. */
const EVENTS_PATH = `/${[...DEMO_ADMIN_MOUNT, ...DEMO_ORDER_EVENTS].join('/')}`

/** Encodes the text frames sent on the stream. */
const encoder = new TextEncoder()

/** Heartbeat comment frame, sent so idle connections and proxies keep the stream open. */
const HEARTBEAT_FRAME = encoder.encode(DemoAdminText.heartbeatFrame)

/** Whether `request` opens the order event stream, whose connection stays open. */
export function isOrderEventsRequest(request: Request): boolean {
  return request.method === 'GET' && new URL(request.url).pathname === EVENTS_PATH
}

/** Sequence of event id `id` when it was made by start `bootId`, else undefined. */
function sequenceOf(id: string | null, bootId: string): number | undefined {
  if (id === null || !id.startsWith(`${bootId}-`)) return undefined
  /** Sequence text. */
  const text = id.slice(bootId.length + 1)
  return /^\d+$/.test(text) ? Number(text) : undefined
}

/** One open connection: its stream controller and heartbeat timer. */
class EventSubscriber {
  /** Controller of the response body; undefined once the connection ends. */
  #controller: ReadableStreamDefaultController<Uint8Array> | undefined
  /** Heartbeat timer of the connection. */
  #heartbeat: ReturnType<typeof setInterval> | undefined
  /** Feed the subscriber leaves when it ends. */
  readonly #feed: OrderEventFeed

  /** Binds the subscriber to the feed it listens to. */
  constructor(feed: OrderEventFeed) {
    this.#feed = feed
  }

  /** Starts the connection: sends `replay` first, then heartbeats until it ends. */
  start(
    controller: ReadableStreamDefaultController<Uint8Array>,
    replay: readonly Uint8Array[]
  ): void {
    this.#controller = controller
    controller.enqueue(HEARTBEAT_FRAME)
    for (const frame of replay) controller.enqueue(frame)
    this.#heartbeat = setInterval(() => this.send(HEARTBEAT_FRAME), DemoAdminStream.heartbeatMs)
  }

  /** Sends one frame; does nothing after the connection ended. */
  send(frame: Uint8Array): void {
    this.#controller?.enqueue(frame)
  }

  /** Ends the connection from the client side (disconnect or abort). Idempotent. */
  end(): void {
    if (this.#controller === undefined) return
    this.#controller = undefined
    clearInterval(this.#heartbeat)
    this.#feed.leave(this)
  }

  /** Ends the connection from the server side and closes the response body. Idempotent. */
  close(): void {
    /** Controller to close, before `end` drops it. */
    const controller = this.#controller
    this.end()
    controller?.close()
  }
}

/** Order events of one service start: the replay ring and the open connections. */
export class OrderEventFeed {
  /** Id of this start; ids from other starts are never replayed. */
  readonly #bootId = crypto.randomUUID().replaceAll('-', '')
  /** Sequence of the last pushed event; 0 before the first. */
  #seq = 0
  /** Replay ring, indexed by `seq % capacity`. */
  readonly #ring: (IStoredEvent | undefined)[] = []
  /** Open connections. */
  readonly #subscribers = new Set<EventSubscriber>()

  /**
   * Opens one stream. When `Last-Event-ID` names an event of this start still in the ring, the
   * events after it are sent first.
   */
  open(request: Request): Response {
    /** New connection. */
    const subscriber = new EventSubscriber(this)
    /** Frames to replay. */
    const replay = this.#replayAfter(request.headers.get('last-event-id'))
    this.#subscribers.add(subscriber)
    request.signal.addEventListener('abort', () => subscriber.end(), { once: true })
    return new Response(
      new ReadableStream<Uint8Array>({
        start: (controller) => subscriber.start(controller, replay),
        cancel: () => subscriber.end()
      }),
      {
        headers: {
          'content-type': DemoAdminText.eventStreamType,
          'cache-control': DemoAdminText.noCache
        }
      }
    )
  }

  /** Pushes one `order` event to every open connection and keeps it for replay. */
  push(data: IOrderEventData): void {
    this.#seq += 1
    /** Encoded event. */
    const frame = encoder.encode(
      DemoAdminText.orderEventFrame(`${this.#bootId}-${this.#seq}`, JSON.stringify(data))
    )
    this.#ring[this.#seq % DemoAdminStream.replayCapacity] = { seq: this.#seq, frame }
    for (const subscriber of this.#subscribers) subscriber.send(frame)
  }

  /** Forgets a connection that ended. */
  leave(subscriber: EventSubscriber): void {
    this.#subscribers.delete(subscriber)
  }

  /** Closes every open connection, so a stopping server has no request left running. */
  close(): void {
    // A Set may drop the entry being visited, so closing while iterating is safe.
    for (const subscriber of this.#subscribers) subscriber.close()
  }

  /** Frames after event `lastEventId`, or none when it is not an event of this start in the ring. */
  #replayAfter(lastEventId: string | null): Uint8Array[] {
    /** Sequence of the last event the client has. */
    const after = sequenceOf(lastEventId, this.#bootId)
    if (after === undefined || after > this.#seq) return []
    /** Oldest sequence still in the ring. */
    const oldest = Math.max(1, this.#seq - DemoAdminStream.replayCapacity + 1)
    if (after < oldest) return []
    /** Frames to send, oldest first. */
    const frames: Uint8Array[] = []
    for (let seq = after + 1; seq <= this.#seq; seq += 1) {
      /** Stored event. */
      const stored = this.#ring[seq % DemoAdminStream.replayCapacity]
      if (stored?.seq === seq) frames.push(stored.frame)
    }
    return frames
  }
}
