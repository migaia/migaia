// @vitest-environment jsdom
/**
 * Browser behavior wiring of the React runtime: an open layer gets a z-index and dismisses on
 * Escape, gesture modifiers reach the latest handler, a mounted node is registered with the agent
 * registry with its latest handlers, the virtual list mounts only the visible window, and boot
 * helpers adapt store handles and mirror resource snapshots into stores.
 */
import { useContext, useRef, type ReactNode } from 'react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { AgentRegistry, Store, type IAgentEvent, type IStoreHandle } from '@migaia/part-runtime'
import type { IBehaviorDismissReason, IGestureKind, IGestureOptions } from '@migaia/part-plugin-dom'
import { useGestureEvent, useNodeBehavior } from '../src/runtime/behavior-hook.ts'
import { useAgentTarget, type IAgentTargetSpec } from '../src/runtime/agent-target.ts'
import { VirtualList } from '../src/runtime/virtual-list.tsx'
import { FragmentDepthContext } from '../src/runtime/fragment-depth.ts'
import {
  createBootStoreHandle,
  mirrorResourceRead,
  type IBootMirrorReader
} from '../src/runtime/boot.ts'
import { flush, mount, type IMounted } from './helpers/runtime-render.tsx'

/** Roots unmounted after each test. */
const mounted: IMounted[] = []

afterEach(async () => {
  for (const root of mounted.splice(0)) await root.unmount()
})

/** Mounts `element` and tracks the root for cleanup. */
async function render(element: ReactNode): Promise<IMounted> {
  /** Mounted root. */
  const root = await mount(element)
  mounted.push(root)
  return root
}

/** Layer node driven by `useNodeBehavior`; renders its z-index. */
function LayerProbe(props: {
  readonly open: boolean
  readonly id?: string
  readonly onDismiss?: (reason: IBehaviorDismissReason) => void
}) {
  /** Layer element. */
  const ref = useRef<HTMLDivElement | null>(null)
  /** Behavior result. */
  const { zIndex } = useNodeBehavior(ref, {
    id: props.id,
    open: props.open,
    escDismiss: true,
    onDismiss: props.onDismiss
  })
  return <div ref={ref}>{zIndex === undefined ? 'closed' : 'layered'}</div>
}

describe('useNodeBehavior', () => {
  it('assigns a z-index while open, dismisses on Escape, and clears when closed', async () => {
    /** Dismiss callback. */
    const onDismiss = vi.fn()
    const root = await render(<LayerProbe open onDismiss={onDismiss} />)
    expect(root.container.textContent).toBe('layered')
    expect(root.container.querySelector('div')?.dataset.layerZ).toMatch(/^\d+$/)
    document.dispatchEvent(new window.KeyboardEvent('keydown', { key: 'Escape' }))
    expect(onDismiss).toHaveBeenCalledWith('esc')
    await root.rerender(<LayerProbe open={false} onDismiss={onDismiss} />)
    expect(root.container.textContent).toBe('closed')
  })

  it('uses an explicit layer id and stays closed when not open', async () => {
    const root = await render(<LayerProbe open={false} id="menu" />)
    expect(root.container.textContent).toBe('closed')
    await root.rerender(<LayerProbe open id="menu" />)
    expect(root.container.textContent).toBe('layered')
  })
})

/** Element driven by `useGestureEvent`; `attach` false leaves the ref empty. */
function GestureProbe(props: {
  readonly kind: IGestureKind
  readonly handler: (detail?: unknown) => void
  readonly options?: IGestureOptions
  readonly attach?: boolean
}) {
  /** Gesture element. */
  const ref = useRef<HTMLDivElement | null>(null)
  useGestureEvent(ref, props.kind, props.handler, props.options)
  return props.attach === false ? null : <div ref={ref} data-gesture={props.kind} />
}

/** Dispatches a pointer event of `type` at (`x`, `y`) on `target`. */
function pointer(target: EventTarget, type: string, x: number, y: number): void {
  target.dispatchEvent(new window.MouseEvent(type, { bubbles: true, clientX: x, clientY: y }))
}

/** Element of the gesture probe of `kind`. */
function gestureEl(root: IMounted, kind: string): HTMLElement {
  return root.container.querySelector(`[data-gesture="${kind}"]`) as HTMLElement
}

describe('useGestureEvent', () => {
  it('fires outside presses only for targets outside the element', async () => {
    /** Handler. */
    const handler = vi.fn()
    const root = await render(<GestureProbe kind="outside" handler={handler} />)
    pointer(gestureEl(root, 'outside'), 'pointerdown', 0, 0)
    expect(handler).not.toHaveBeenCalled()
    pointer(document.body, 'pointerdown', 0, 0)
    expect(handler).toHaveBeenCalledTimes(1)
  })

  it('fires a long press after the hold time', async () => {
    /** Handler. */
    const handler = vi.fn()
    const root = await render(
      <GestureProbe kind="longpress" handler={handler} options={{ ms: 5 }} />
    )
    pointer(gestureEl(root, 'longpress'), 'pointerdown', 10, 10)
    await flush(() => new Promise((resolve) => setTimeout(resolve, 20)))
    expect(handler).toHaveBeenCalledWith(expect.objectContaining({ dx: 0, dy: 0 }))
  })

  it('fires a swipe past the threshold in the configured direction', async () => {
    /** Handler. */
    const handler = vi.fn()
    const root = await render(
      <GestureProbe
        kind="swipe"
        handler={handler}
        options={{ threshold: 10, direction: 'right' }}
      />
    )
    /** Swipe element. */
    const el = gestureEl(root, 'swipe')
    pointer(el, 'pointerdown', 0, 0)
    pointer(el, 'pointerup', 50, 0)
    expect(handler).toHaveBeenCalledWith(expect.objectContaining({ dx: 50, direction: 'right' }))
  })

  it('fires drag moves after a press on the element', async () => {
    /** Handler. */
    const handler = vi.fn()
    const root = await render(<GestureProbe kind="drag" handler={handler} />)
    pointer(gestureEl(root, 'drag'), 'pointerdown', 0, 0)
    pointer(window, 'pointermove', 4, 3)
    pointer(window, 'pointerup', 4, 3)
    expect(handler).toHaveBeenCalledWith(expect.objectContaining({ dx: 4, dy: 3, phase: 'move' }))
  })

  it('does not attach while disabled or without an element', async () => {
    /** Handler. */
    const handler = vi.fn()
    await render(<GestureProbe kind="outside" handler={handler} options={{ enabled: false }} />)
    await render(<GestureProbe kind="outside" handler={handler} attach={false} />)
    pointer(document.body, 'pointerdown', 0, 0)
    expect(handler).not.toHaveBeenCalled()
  })
})

/** Node registered with the agent registry. */
function AgentProbe(props: { readonly spec: IAgentTargetSpec; readonly registry: AgentRegistry }) {
  /** Node element. */
  const ref = useRef<HTMLButtonElement | null>(null)
  useAgentTarget(ref, props.spec, props.registry)
  return <button ref={ref}>go</button>
}

describe('useAgentTarget', () => {
  it('registers the mounted node with the latest render values and removes it on unmount', async () => {
    /** Isolated registry. */
    const registry = new AgentRegistry()
    /** First handler. */
    const first: IAgentEvent = { kind: 'ui', run: vi.fn() }
    /** Second handler. */
    const second: IAgentEvent = { kind: 'write', run: vi.fn() }
    const root = await render(
      <AgentProbe
        registry={registry}
        spec={{
          address: 'node:home/save',
          part: 'button',
          describe: 'Save',
          events: { click: first }
        }}
      />
    )
    /** Registered target. */
    const target = registry.find('node:home/save')
    expect(target?.part).toBe('button')
    expect(target?.describe).toBe('Save')
    expect(target?.itemIndex).toBeUndefined()
    expect(target?.element()).toBe(root.container.querySelector('button'))
    await root.rerender(
      <AgentProbe
        registry={registry}
        spec={{
          address: 'node:home/save',
          part: 'button',
          describe: 'Store',
          events: { click: second }
        }}
      />
    )
    expect(registry.find('node:home/save')).toBe(target)
    expect(target?.describe).toBe('Store')
    expect(target?.events.click).toBe(second)
    await root.rerender(
      <AgentProbe
        registry={registry}
        spec={{ address: 'node:home/row', itemIndex: 2, part: 'row', events: {} }}
      />
    )
    expect(registry.find('node:home/save')).toBeUndefined()
    expect(registry.find('node:home/row', 2)?.address).toBe('node:home/row')
    expect(registry.find('node:home/row', 2)?.itemIndex).toBe(2)
    await root.unmount()
    mounted.pop()
    expect(registry.list()).toEqual([])
  })
})

/** Row datum of the virtual list. */
type IItem = { readonly id: string }

/** Renders item `i`. */
function renderItem(item: IItem): ReactNode {
  return <span>{item.id}</span>
}

/** Key of item `i`. */
function itemKey(item: IItem): string {
  return item.id
}

/** 100 list rows `r0..r99`. */
const ROWS: readonly IItem[] = Array.from({ length: 100 }, (_, i) => ({ id: `r${i}` }))

describe('VirtualList', () => {
  it('mounts only the visible window plus overscan and follows scrolling', async () => {
    const root = await render(
      <VirtualList
        rows={ROWS}
        itemHeight={20}
        height={100}
        overscan={2}
        getKey={itemKey}
        renderRow={renderItem}
        className="list"
      />
    )
    /** Scroll viewport. */
    const viewport = root.container.querySelector('[data-virtual-list]') as HTMLElement
    expect(viewport.className).toBe('list')
    expect([viewport.dataset.virtualStart, viewport.dataset.virtualEnd]).toEqual(['0', '7'])
    expect(viewport.querySelectorAll('[data-virtual-index]')).toHaveLength(7)
    await flush(() => {
      viewport.scrollTop = 400
      viewport.dispatchEvent(new window.Event('scroll', { bubbles: true }))
    })
    expect([viewport.dataset.virtualStart, viewport.dataset.virtualEnd]).toEqual(['18', '27'])
    expect(viewport.textContent?.startsWith('r18')).toBe(true)
  })

  it('uses default height and overscan, index keys, and clamps a zero row height', async () => {
    const root = await render(<VirtualList rows={ROWS} itemHeight={0} renderRow={renderItem} />)
    /** Scroll viewport. */
    const viewport = root.container.querySelector('[data-virtual-list]') as HTMLElement
    // Height 400 at 1px rows shows 400 rows, capped by the 100 available.
    expect([viewport.dataset.virtualStart, viewport.dataset.virtualEnd]).toEqual(['0', '100'])
    expect(viewport.style.height).toBe('400px')
  })
})

/** Renders the depth from `FragmentDepthContext`. */
function DepthProbe() {
  return <span>{useContext(FragmentDepthContext)}</span>
}

describe('FragmentDepthContext', () => {
  it('defaults to depth 0 and passes a provided depth down', async () => {
    const root = await render(
      <>
        <DepthProbe />
        <FragmentDepthContext.Provider value={3}>
          <DepthProbe />
        </FragmentDepthContext.Provider>
      </>
    )
    expect(root.container.textContent).toBe('03')
  })
})

/** Store state of the boot tests. */
type IAppState = { readonly user?: string; readonly status?: string; readonly n?: number }

/** Store handle without `setField`, recording replaced states. */
class PlainHandle implements IStoreHandle<IAppState | null> {
  /** Current state. */
  state: IAppState | null
  /** Creates the handle with `initial`. */
  constructor(initial: IAppState | null) {
    this.state = initial
  }
  /** Current state. */
  get(): IAppState | null {
    return this.state
  }
  /** Replaces the state. */
  set(next: IAppState | null): void {
    this.state = next
  }
  /** Applies `change`. */
  update(change: (current: IAppState | null) => IAppState | null): void {
    this.state = change(this.state)
  }
}

/** Resource reader whose snapshot the test publishes. */
class MirrorReader implements IBootMirrorReader {
  /** Current snapshot. */
  #snap: { readonly data?: unknown; readonly status?: string } = {}
  /** Listeners. */
  readonly #listeners = new Set<() => void>()

  /** Current snapshot. */
  get = (): { readonly data?: unknown; readonly status?: string } => this.#snap

  /** Adds a listener. */
  subscribe = (listener: () => void): (() => void) => {
    this.#listeners.add(listener)
    return () => this.#listeners.delete(listener)
  }

  /** Publishes `snap`. */
  publish(snap: { readonly data?: unknown; readonly status?: string }): void {
    this.#snap = snap
    for (const listener of this.#listeners) listener()
  }
}

describe('boot store helpers', () => {
  it('adapts a store with setField and forwards every operation', () => {
    /** Built-in store. */
    const store = new Store<IAppState>({ n: 1 })
    /** Adapted handle. */
    const handle = createBootStoreHandle(store, store.subscribe)
    /** Listener. */
    const listener = vi.fn()
    /** Unsubscribe. */
    const off = handle.subscribe(listener)
    handle.set({ n: 2 })
    handle.update((s) => ({ ...s, n: (s.n ?? 0) + 1 }))
    handle.setField('user', 'ann')
    expect(handle.get()).toEqual({ n: 3, user: 'ann' })
    expect(listener).toHaveBeenCalledTimes(3)
    off()
  })

  it('falls back to a record update without setField and leaves non-records untouched', () => {
    /** Plain handle. */
    const plain = new PlainHandle({ n: 1 })
    /** Adapted handle. */
    const handle = createBootStoreHandle(plain, () => () => undefined)
    handle.setField('user', 'bo')
    expect(handle.get()).toEqual({ n: 1, user: 'bo' })
    plain.state = null
    handle.setField('user', 'cy')
    expect(handle.get()).toBeNull()
  })

  it('mirrors resource data and status into the store, skipping error envelopes when asked', () => {
    /** Target store. */
    const store = new Store<IAppState & { readonly profile?: unknown }>({})
    /** Reader. */
    const reader = new MirrorReader()
    /** Unsubscribe. */
    const off = mirrorResourceRead(store, reader, {
      field: 'profile',
      statusField: 'status',
      skipOnErrorResult: true
    })
    expect(store.get()).toEqual({})
    reader.publish({ status: 'loading' })
    expect(store.get()).toEqual({ status: 'loading' })
    reader.publish({ status: 'ready', data: { ok: true, name: 'A' } })
    expect(store.get()).toEqual({ status: 'ready', profile: { ok: true, name: 'A' } })
    reader.publish({ status: 'error', data: { ok: false } })
    expect(store.get()).toEqual({ status: 'error', profile: { ok: true, name: 'A' } })
    off()
    reader.publish({ status: 'ready', data: 'late' })
    expect(store.get().status).toBe('error')
  })

  it('mirrors error envelopes and primitive data when skipping is off', () => {
    /** Target store. */
    const store = new Store<Record<string, unknown>>({})
    /** Reader. */
    const reader = new MirrorReader()
    reader.publish({ data: { ok: false } })
    mirrorResourceRead(store, reader, { field: 'result' })
    expect(store.get()).toEqual({ result: { ok: false } })
    reader.publish({ data: null, status: 'ready' })
    expect(store.get()).toEqual({ result: null })
  })
})
