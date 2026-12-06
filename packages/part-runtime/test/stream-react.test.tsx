// @vitest-environment jsdom
/**
 * Views bound to one stream resource share it: the React hooks the generated pages use read a
 * `ResourceStream` like a read, two nodes open one connection (StrictMode too), and the bound
 * connection state, status and data follow the events as they arrive.
 */
import { act, StrictMode, type ReactNode } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { useResource, useResourceSelect } from '../../part-plugin-react/src/runtime/runtime.tsx'
import {
  fetchSse,
  ResourceStream,
  setSseFeature,
  type IHttpInterceptorRequest,
  type ISnapshot,
  type ISseFeature,
  type ISseSink,
  type IStreamEvent
} from '../src/index.ts'

/** Enables React `act(...)` flushing inside jsdom. */
;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

/** Transport recording the sinks it was given. */
class FakeSse implements ISseFeature {
  /** Transport name. */
  readonly name = 'fake'
  /** Sinks in open order. */
  readonly sinks: ISseSink[] = []

  /** Records the connection. */
  open(_request: IHttpInterceptorRequest, sink: ISseSink): void {
    this.sinks.push(sink)
  }
}

/** Data type of the test stream. */
type IEvents = readonly IStreamEvent<{ readonly n: number }>[]

/** Fake transport of the current test. */
let transport: FakeSse
/** Mount point. */
let container: HTMLDivElement
/** React root. */
let root: Root
/** Stream under test. */
let stream: ResourceStream<IEvents, { readonly n: number }>

beforeEach(() => {
  transport = new FakeSse()
  setSseFeature(transport)
  stream = new ResourceStream('orders-api.events', () => ({ url: '/events', options: {} }), {
    fold: 'append',
    maxItems: 50
  })
  container = document.createElement('div')
  document.body.appendChild(container)
  root = createRoot(container)
})

afterEach(async () => {
  await act(async () => {
    root.unmount()
  })
  container.remove()
  stream.dispose()
  setSseFeature(fetchSse)
})

/** Selects the connection state, as a `connection.state` binding does. */
function connectionState(snapshot: ISnapshot<IEvents>): string | undefined {
  return snapshot.connection?.state
}

/** Node bound to `connection.state`. */
function StateNode(): ReactNode {
  return <span data-testid="state">{useResourceSelect(stream, connectionState)}</span>
}

/** Node bound to the whole snapshot: its status and how many events it holds. */
function FeedNode(): ReactNode {
  /** Snapshot. */
  const snapshot = useResource(stream)
  return <span data-testid="feed">{`${snapshot.status}:${snapshot.data?.length ?? 0}`}</span>
}

/** Text of the node with `testId`. */
function text(testId: string): string {
  return container.querySelector(`[data-testid="${testId}"]`)?.textContent ?? ''
}

/** Renders both nodes, optionally inside StrictMode, and lets the connection start. */
async function mount(strict: boolean): Promise<void> {
  /** Both bound nodes. */
  const nodes = (
    <>
      <StateNode />
      <FeedNode />
    </>
  )
  await act(async () => {
    root.render(strict ? <StrictMode>{nodes}</StrictMode> : nodes)
  })
  await act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 0))
  })
}

/** Pushes one `n` event on the open connection. */
async function push(n: number): Promise<void> {
  await act(async () => {
    transport.sinks[0]?.events([{ type: 'message', data: JSON.stringify({ n }) }])
  })
}

describe('dev inspection', () => {
  it('lists the stream in the dev registry the editor reads statuses from', () => {
    /** Dev registry of the page. */
    const registry = (window as unknown as { __partReads?: Record<string, unknown> }).__partReads
    expect(registry?.['orders-api.events']).toBe(stream)
  })
})

describe('stream bindings in React', () => {
  it.each([false, true])(
    'share one connection and follow the events (StrictMode %s)',
    async (strict) => {
      await mount(strict)
      expect(transport.sinks).toHaveLength(1)
      expect([text('state'), text('feed')]).toEqual(['connecting', 'loading:0'])
      await act(async () => {
        transport.sinks[0]?.opened()
      })
      await push(1)
      expect([text('state'), text('feed')]).toEqual(['open', 'ready:1'])
      await push(2)
      expect([text('state'), text('feed')]).toEqual(['open', 'ready:2'])
      expect(transport.sinks).toHaveLength(1)
    }
  )
})
