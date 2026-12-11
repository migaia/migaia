// @vitest-environment jsdom
/**
 * React runtime hooks of `runtime.tsx`: store and resource subscriptions re-render on change, the
 * translator follows the i18n locale, a context store copies only real changes, async derives
 * publish the latest run only (with cache and error wrapping), the form model hook drives its
 * `FormRuntime`, observer and canvas hooks attach and detach, and the node error boundary shows its
 * fallback.
 */
import { useRef, type ReactNode, type RefObject } from 'react'
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import {
  DeriveCache,
  Store,
  type IAsyncDeriveSnapshot,
  type IExternalStore,
  type IResourceSource,
  type ISnapshot
} from '@migaia/part-runtime'
import { I18nRuntime } from '@migaia/part-runtime/shell'
import type { IModelConfig } from '@migaia/part-host'
import {
  NodeErrorBoundary,
  useAsyncDerive,
  useCanvas,
  useExternalSelect,
  useFormModel,
  useLocale,
  useObserverEvent,
  useResource,
  useResourceSelect,
  useSelect,
  useStoreInstance,
  useSyncContextStore,
  useT,
  type IAsyncDeriveCacheArg,
  type ICanvasDrawFn,
  type IUseFormModelResult
} from '../src/runtime/runtime.tsx'
import { flush, mount, type IMounted } from './helpers/runtime-render.tsx'

/** Holder a probe component writes its latest hook result into. */
type IHolder<T> = { current?: T }

/** Roots unmounted after each test. */
const mounted: IMounted[] = []

afterEach(async () => {
  for (const root of mounted.splice(0)) await root.unmount()
  vi.restoreAllMocks()
})

/** Mounts `element` and tracks the root for cleanup. */
async function render(element: ReactNode): Promise<IMounted> {
  /** Mounted root. */
  const root = await mount(element)
  mounted.push(root)
  return root
}

/** State shape of the counter stores below. */
type ICounter = { readonly count: number; readonly label: string }

/** Renders the selected `count` of a built-in store. */
function SelectProbe(props: { readonly store: Store<ICounter> }) {
  /** Selected count. */
  const count = useSelect(props.store, (s) => s.count)
  return <span>{count}</span>
}

/** Renders the selected `label` of an external store. */
function ExternalProbe(props: { readonly store: IExternalStore<ICounter> }) {
  /** Selected label. */
  const label = useExternalSelect(props.store, (s) => s.label)
  return <span>{label}</span>
}

/** Minimal external store (`getState`/`setState`/`subscribe`) used by the probes. */
class ExternalCounter implements IExternalStore<ICounter> {
  /** Current state. */
  #state: ICounter = { count: 0, label: 'a' }
  /** Change listeners. */
  readonly #listeners = new Set<() => void>()

  /** Current state. */
  getState = (): ICounter => this.#state

  /** Replaces the state and notifies listeners. */
  setState = (next: ICounter | ((current: ICounter) => ICounter)): void => {
    this.#state = typeof next === 'function' ? next(this.#state) : next
    for (const listener of this.#listeners) listener()
  }

  /** Adds a listener; returns its removal. */
  subscribe = (listener: () => void): (() => void) => {
    this.#listeners.add(listener)
    return () => this.#listeners.delete(listener)
  }
}

/** Renders the identity tag of the store instance it keeps for its mount. */
function InstanceProbe(props: {
  readonly factory: () => object
  readonly out: IHolder<object>
  readonly tick: number
}) {
  props.out.current = useStoreInstance(props.factory)
  return <span>{props.tick}</span>
}

/** Fake resource source counting `ensure` calls. */
class FakeResource implements IResourceSource<string> {
  /** Snapshot served by `get`. */
  #snapshot: ISnapshot<string> = { status: 'loading' }
  /** Change listeners. */
  readonly #listeners = new Set<() => void>()
  /** Number of `ensure` calls. */
  ensured = 0

  /** Current snapshot. */
  get = (): ISnapshot<string> => this.#snapshot

  /** Adds a listener; returns its removal. */
  subscribe = (listener: () => void): (() => void) => {
    this.#listeners.add(listener)
    return () => this.#listeners.delete(listener)
  }

  /** Counts the start request. */
  ensure(): void {
    this.ensured += 1
  }

  /** Publishes `next` to the listeners. */
  publish(next: ISnapshot<string>): void {
    this.#snapshot = next
    for (const listener of this.#listeners) listener()
  }
}

/** Renders the full resource snapshot and one selected field. */
function ResourceProbe(props: { readonly read: FakeResource }) {
  /** Whole snapshot. */
  const snap = useResource(props.read)
  /** Selected status. */
  const status = useResourceSelect(props.read, (s) => s.status)
  return (
    <span>
      {status}:{snap.data ?? '-'}
    </span>
  )
}

/** Renders a translated key and the active locale. */
function I18nProbe(props: { readonly i18n: I18nRuntime }) {
  /** Version-keyed translator. */
  const t = useT(props.i18n)
  /** Active locale. */
  const locale = useLocale(props.i18n)
  return (
    <span>
      {locale}:{t('hello', { name: 'Ann' })}
    </span>
  )
}

/** Syncs `target` from `source` with the context-store hook. */
function ContextSyncProbe(props: {
  readonly target: Store<ICounter>
  readonly source: Store<ICounter>
  readonly subscribe: (onChange: () => void) => () => void
}) {
  useSyncContextStore(props.target, () => props.source.get(), props.subscribe)
  return null
}

/** Runs one async derive and writes its snapshot to `out`. */
function AsyncProbe(props: {
  readonly compute: (signal: AbortSignal) => Promise<string>
  readonly deps: readonly unknown[]
  readonly cache?: IAsyncDeriveCacheArg<string>
  readonly out: IHolder<IAsyncDeriveSnapshot<string>>
}) {
  props.out.current = useAsyncDerive(props.compute, props.deps, props.cache)
  return null
}

/** Promise whose settlement the test controls. */
class Deferred<T> {
  /** Settled promise handed to the code under test. */
  readonly promise: Promise<T>
  /** Fulfils `promise`. */
  resolve!: (value: T) => void
  /** Rejects `promise`. */
  reject!: (reason: unknown) => void

  /** Creates the pending promise. */
  constructor() {
    this.promise = new Promise<T>((resolve, reject) => {
      this.resolve = resolve
      this.reject = reject
    })
  }
}

describe('store, resource and i18n subscriptions', () => {
  it('re-renders on store changes for built-in and external stores', async () => {
    /** Built-in store. */
    const store = new Store<ICounter>({ count: 1, label: 'x' })
    /** External store. */
    const external = new ExternalCounter()
    const root = await render(
      <>
        <SelectProbe store={store} />
        <ExternalProbe store={external} />
      </>
    )
    expect(root.container.textContent).toBe('1a')
    await flush(() => store.set({ count: 2, label: 'x' }))
    await flush(() => external.setState({ count: 0, label: 'b' }))
    expect(root.container.textContent).toBe('2b')
  })

  it('creates a scoped store once per mount and keeps it across renders', async () => {
    /** Factory counting its calls. */
    const factory = vi.fn(() => ({ id: Math.random() }))
    /** Latest kept instance. */
    const out: IHolder<object> = {}
    const root = await render(<InstanceProbe factory={factory} out={out} tick={0} />)
    /** Instance of the first render. */
    const first = out.current
    await root.rerender(<InstanceProbe factory={factory} out={out} tick={1} />)
    expect(out.current).toBe(first)
    expect(factory).toHaveBeenCalledTimes(1)
  })

  it('starts the resource and follows its snapshot', async () => {
    /** Resource source. */
    const read = new FakeResource()
    const root = await render(<ResourceProbe read={read} />)
    expect(read.ensured).toBeGreaterThan(0)
    expect(root.container.textContent).toBe('loading:-')
    await flush(() => read.publish({ status: 'ready', data: 'rows' }))
    expect(root.container.textContent).toBe('ready:rows')
  })

  it('translates with the active locale and re-renders on a locale switch', async () => {
    /** Runtime with two locales. */
    const i18n = new I18nRuntime('en', {
      common: { en: { hello: 'Hello {name}' }, zh: { hello: '你好 {name}' } }
    })
    const root = await render(<I18nProbe i18n={i18n} />)
    expect(root.container.textContent).toBe('en:Hello Ann')
    await flush(() => i18n.setLocale('zh'))
    expect(root.container.textContent).toBe('zh:你好 Ann')
  })
})

describe('useSyncContextStore', () => {
  it('copies the source snapshot once on mount and again only when a field changes', async () => {
    /** Context-backing store. */
    const target = new Store<ICounter>({ count: 0, label: '' })
    /** Underlying source store. */
    const source = new Store<ICounter>({ count: 1, label: 'a' })
    /** Writes into the target. */
    const setSpy = vi.spyOn(target, 'set')
    await render(<ContextSyncProbe target={target} source={source} subscribe={source.subscribe} />)
    expect(target.get()).toEqual({ count: 1, label: 'a' })
    expect(setSpy).toHaveBeenCalledTimes(1)
    // A new but equal snapshot does not write.
    await flush(() => source.set({ count: 1, label: 'a' }))
    expect(setSpy).toHaveBeenCalledTimes(1)
    await flush(() => source.set({ count: 2, label: 'a' }))
    expect(target.get().count).toBe(2)
    expect(setSpy).toHaveBeenCalledTimes(2)
  })
})

describe('useAsyncDerive', () => {
  it('goes from loading to ready and keeps the last data while reloading', async () => {
    /** First run. */
    const first = new Deferred<string>()
    /** Second run. */
    const second = new Deferred<string>()
    /** Latest snapshot. */
    const out: IHolder<IAsyncDeriveSnapshot<string>> = {}
    const root = await render(<AsyncProbe compute={() => first.promise} deps={[1]} out={out} />)
    expect(out.current).toEqual({ status: 'loading' })
    await flush(() => first.resolve('one'))
    expect(out.current).toEqual({ status: 'ready', data: 'one' })
    await root.rerender(<AsyncProbe compute={() => second.promise} deps={[2]} out={out} />)
    expect(out.current).toEqual({ status: 'loading', data: 'one' })
    await flush(() => second.resolve('two'))
    expect(out.current).toEqual({ status: 'ready', data: 'two' })
  })

  it('drops a superseded run and aborts its signal', async () => {
    /** Slow first run. */
    const slow = new Deferred<string>()
    /** Signals seen by compute. */
    const signals: AbortSignal[] = []
    /** Latest snapshot. */
    const out: IHolder<IAsyncDeriveSnapshot<string>> = {}
    const root = await render(
      <AsyncProbe
        compute={(signal) => {
          signals.push(signal)
          return slow.promise
        }}
        deps={['a']}
        out={out}
      />
    )
    await root.rerender(
      <AsyncProbe
        compute={(signal) => {
          signals.push(signal)
          return Promise.resolve('fast')
        }}
        deps={['b']}
        out={out}
      />
    )
    await flush()
    expect(out.current).toEqual({ status: 'ready', data: 'fast' })
    expect(signals[0].aborted).toBe(true)
    await flush(() => slow.resolve('stale'))
    expect(out.current).toEqual({ status: 'ready', data: 'fast' })
  })

  it('wraps a non-Error rejection and keeps the reason on cause', async () => {
    /** Latest snapshot. */
    const out: IHolder<IAsyncDeriveSnapshot<string>> = {}
    await render(<AsyncProbe compute={() => Promise.reject('boom')} deps={[]} out={out} />)
    await flush()
    expect(out.current?.status).toBe('error')
    expect(out.current?.error).toBeInstanceOf(Error)
    expect(out.current?.error?.message).toBe('boom')
    expect(out.current?.error?.cause).toBe('boom')
  })

  it('passes an Error rejection through unchanged', async () => {
    /** Thrown error. */
    const failure = new TypeError('bad input')
    /** Latest snapshot. */
    const out: IHolder<IAsyncDeriveSnapshot<string>> = {}
    await render(<AsyncProbe compute={() => Promise.reject(failure)} deps={[]} out={out} />)
    await flush()
    expect(out.current).toEqual({ status: 'error', error: failure })
  })

  it('serves a fresh cache hit without computing and caches ready data', async () => {
    /** Shared cache. */
    const store = new DeriveCache<string>()
    store.set('k1', 'cached', 60_000)
    /** Compute counting its calls. */
    const compute = vi.fn(() => Promise.resolve('computed'))
    /** Latest snapshot. */
    const out: IHolder<IAsyncDeriveSnapshot<string>> = {}
    const root = await render(
      <AsyncProbe compute={compute} deps={[]} cache={{ store, key: 'k1' }} out={out} />
    )
    expect(out.current).toEqual({ status: 'ready', data: 'cached' })
    expect(compute).not.toHaveBeenCalled()
    await root.rerender(
      <AsyncProbe compute={compute} deps={[]} cache={{ store, key: 'k2', ttl: 60_000 }} out={out} />
    )
    await flush()
    expect(out.current).toEqual({ status: 'ready', data: 'computed' })
    expect(store.get('k2')).toEqual({ hit: true, value: 'computed' })
  })

  it('starts loading when the cache misses on mount', async () => {
    /** Empty cache. */
    const store = new DeriveCache<string>()
    /** Pending run. */
    const run = new Deferred<string>()
    /** Latest snapshot. */
    const out: IHolder<IAsyncDeriveSnapshot<string>> = {}
    await render(
      <AsyncProbe compute={() => run.promise} deps={[]} cache={{ store, key: 'miss' }} out={out} />
    )
    expect(out.current).toEqual({ status: 'loading' })
    await flush(() => run.resolve('v'))
    expect(store.get('miss')).toEqual({ hit: true, value: 'v' })
  })
})

/** Model with one required customer field. */
const ORDER_MODEL = {
  kind: 'model',
  fields: {
    customer: { type: 'string', required: true, label: 'customerLabel' },
    qty: { type: 'number' }
  }
} as unknown as IModelConfig

/** Value shape of `ORDER_MODEL`. */
type IOrder = { readonly customer: string; readonly qty: number }

/** Mounts `useFormModel` and writes its result to `out`. */
function FormProbe(props: {
  readonly out: IHolder<IUseFormModelResult<IOrder>>
  readonly leavePrompt?: boolean | string
  readonly i18n?: I18nRuntime
}) {
  props.out.current = useFormModel<IOrder>('order', ORDER_MODEL, {
    leavePrompt: props.leavePrompt,
    i18n: props.i18n
  })
  return null
}

describe('useFormModel', () => {
  it('exposes the snapshot and drives the runtime through its bound controls', async () => {
    /** Latest hook result. */
    const out: IHolder<IUseFormModelResult<IOrder>> = {}
    await render(<FormProbe out={out} />)
    expect(out.current?.dirty).toBe(false)
    await flush(() => out.current?.setValue('customer', 'Ann'))
    expect(out.current?.values.customer).toBe('Ann')
    expect(out.current?.getFormattedValue('customer')).toBe('Ann')
    await flush(() => out.current?.setInputValue('qty', '3'))
    expect(out.current?.values.qty).toBe(3)
    expect(out.current?.validate()).toEqual({})
    /** Values seen by the submit handler. */
    const seen: IOrder[] = []
    let ok = false
    await flush(async () => {
      ok = (await out.current?.submit((values) => void seen.push(values))) === true
    })
    expect(ok).toBe(true)
    expect(seen[0]?.customer).toBe('Ann')
    await flush(() => out.current?.reset({ customer: 'Bo' }))
    expect(out.current?.values.customer).toBe('Bo')
    await flush(() => out.current?.setValue('customer', ''))
    expect(Object.keys(out.current?.validate() ?? {})).toEqual(['customer'])
  })

  it('prompts before leaving while dirty when the leave prompt is on', async () => {
    /** Latest hook result. */
    const out: IHolder<IUseFormModelResult<IOrder>> = {}
    await render(<FormProbe out={out} leavePrompt="Unsaved order" />)
    await flush(() => out.current?.setValue('customer', 'Ann'))
    /** Simulated navigation away. */
    const event = new window.Event('beforeunload', { cancelable: true })
    window.dispatchEvent(event)
    expect(event.defaultPrevented).toBe(true)
  })

  it('does not prompt when the leave prompt is off', async () => {
    /** Latest hook result. */
    const out: IHolder<IUseFormModelResult<IOrder>> = {}
    await render(<FormProbe out={out} leavePrompt />)
    // Clean form: the listener is attached but lets the navigation through.
    /** Simulated navigation away. */
    const clean = new window.Event('beforeunload', { cancelable: true })
    window.dispatchEvent(clean)
    expect(clean.defaultPrevented).toBe(false)
  })

  it('rewrites rule messages in the i18n locale after a switch', async () => {
    /** App i18n runtime. */
    const i18n = new I18nRuntime('en', {
      common: { en: { customerLabel: 'Customer' }, zh: { customerLabel: '客户' } }
    })
    /** Latest hook result. */
    const out: IHolder<IUseFormModelResult<IOrder>> = {}
    await render(<FormProbe out={out} i18n={i18n} />)
    await flush(() => out.current?.validate())
    expect(out.current?.errors.customer).toBe('Customer is required')
    await flush(() => i18n.setLocale('zh'))
    expect(out.current?.errors.customer).toBe('客户为必填项')
  })
})

/** Calls `useObserverEvent` on its own `<div>` or on no element. */
function ObserverProbe(props: {
  readonly source: 'mutate' | 'window-resize' | 'visible'
  readonly onEvent: (detail: unknown) => void
  readonly enabled?: boolean
  readonly attach: boolean
  readonly out: IHolder<RefObject<HTMLDivElement | null>>
}) {
  /** Observed element ref. */
  const ref = useRef<HTMLDivElement | null>(null)
  props.out.current = ref
  useObserverEvent(ref, props.source, props.onEvent, { enabled: props.enabled })
  return props.attach ? <div ref={ref} /> : null
}

describe('useObserverEvent', () => {
  it('reports DOM mutations of the referenced element', async () => {
    /** Handler. */
    const onEvent = vi.fn()
    /** Element ref. */
    const out: IHolder<RefObject<HTMLDivElement | null>> = {}
    await render(<ObserverProbe source="mutate" onEvent={onEvent} attach out={out} />)
    await flush(() => out.current?.current?.appendChild(document.createElement('i')))
    expect(onEvent).toHaveBeenCalledWith({ count: 1 })
  })

  it('stays detached while disabled or when an element source has no element', async () => {
    /** Handler. */
    const onEvent = vi.fn()
    /** Element ref. */
    const out: IHolder<RefObject<HTMLDivElement | null>> = {}
    await render(
      <ObserverProbe source="mutate" onEvent={onEvent} enabled={false} attach out={out} />
    )
    await flush(() => out.current?.current?.appendChild(document.createElement('i')))
    /** Second ref without element. */
    const none: IHolder<RefObject<HTMLDivElement | null>> = {}
    await render(<ObserverProbe source="visible" onEvent={onEvent} attach={false} out={none} />)
    expect(onEvent).not.toHaveBeenCalled()
  })

  it('observes window sources without an element', async () => {
    /** Handler. */
    const onEvent = vi.fn()
    /** Element ref. */
    const out: IHolder<RefObject<HTMLDivElement | null>> = {}
    await render(
      <ObserverProbe source="window-resize" onEvent={onEvent} attach={false} out={out} />
    )
    window.dispatchEvent(new window.Event('resize'))
    expect(onEvent).toHaveBeenCalledTimes(1)
  })
})

/** Renders a canvas driven by `useCanvas`. */
function CanvasProbe(props: { readonly draw: ICanvasDrawFn; readonly animate?: boolean }) {
  /** Canvas ref. */
  const ref = useCanvas(props.draw, { animate: props.animate })
  return <canvas ref={ref} />
}

/** Canvas probe that never renders its canvas. */
function DetachedCanvasProbe(props: { readonly draw: ICanvasDrawFn }) {
  useCanvas(props.draw)
  return null
}

/** Resize callback captured from the stubbed `ResizeObserver`. */
const resizeCallbacks: ((entries: readonly unknown[]) => void)[] = []

/** `ResizeObserver` stand-in recording its callback; jsdom has none. */
class StubResizeObserver {
  /** Records the callback the observer pool passes. */
  constructor(callback: (entries: readonly unknown[]) => void) {
    resizeCallbacks.push(callback)
  }
  /** No-op observe. */
  observe(): void {}
  /** No-op unobserve. */
  unobserve(): void {}
  /** No-op disconnect. */
  disconnect(): void {}
}

/** Pending animation frame callbacks of the stubbed `requestAnimationFrame`. */
const frames = new Map<number, (time: number) => void>()

/** Next frame handle. */
let nextFrame = 0

/** Queues `callback` as the next animation frame; returns its handle. */
function stubRequestFrame(callback: (time: number) => void): number {
  nextFrame += 1
  frames.set(nextFrame, callback)
  return nextFrame
}

/** Drops a queued frame. */
function stubCancelFrame(handle: number): void {
  frames.delete(handle)
}

describe('useCanvas', () => {
  beforeAll(() => {
    Object.assign(globalThis, {
      ResizeObserver: StubResizeObserver,
      requestAnimationFrame: stubRequestFrame,
      cancelAnimationFrame: stubCancelFrame
    })
  })

  it('draws on mount, on resize and on every animation frame, then stops on unmount', async () => {
    /** 2D context stand-in. */
    const ctx = { tag: 'ctx' } as unknown as CanvasRenderingContext2D
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(ctx as never)
    /** Draw callback. */
    const draw = vi.fn<ICanvasDrawFn>()
    const root = await render(<CanvasProbe draw={draw} animate />)
    /** Canvas element. */
    const canvas = root.container.querySelector('canvas') as HTMLCanvasElement
    expect(draw).toHaveBeenCalledTimes(1)
    expect(draw.mock.calls[0][0]).toBe(ctx)
    expect(draw.mock.calls[0][1]).toMatchObject({ width: 1, height: 1, pixelRatio: 1 })
    expect(canvas.width).toBe(1)
    resizeCallbacks.at(-1)?.([{ target: canvas, contentRect: { width: 5, height: 5 } }])
    expect(draw).toHaveBeenCalledTimes(2)
    /** Queued animation frame. */
    const [handle, tick] = [...frames.entries()][0]
    frames.delete(handle)
    tick(42)
    expect(draw).toHaveBeenLastCalledWith(ctx, expect.objectContaining({ time: 42 }))
    expect(frames.size).toBe(1)
    await root.unmount()
    mounted.pop()
    expect(frames.size).toBe(0)
  })

  it('does not draw without a canvas element or a 2D context', async () => {
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null)
    /** Draw callback. */
    const draw = vi.fn<ICanvasDrawFn>()
    await render(<CanvasProbe draw={draw} />)
    await render(<DetachedCanvasProbe draw={draw} />)
    expect(draw).not.toHaveBeenCalled()
  })
})

/** Child that throws while rendering. */
function Thrower(): ReactNode {
  throw new Error('render failed')
}

describe('NodeErrorBoundary', () => {
  it('renders children, or the fallback text or error message after a throw', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined)
    const ok = await render(
      <NodeErrorBoundary>
        <b>fine</b>
      </NodeErrorBoundary>
    )
    expect(ok.container.textContent).toBe('fine')
    const withText = await render(
      <NodeErrorBoundary fallbackText="Something broke">
        <Thrower />
      </NodeErrorBoundary>
    )
    expect(withText.container.textContent).toBe('Something broke')
    const withMessage = await render(
      <NodeErrorBoundary>
        <Thrower />
      </NodeErrorBoundary>
    )
    expect(withMessage.container.textContent).toBe('render failed')
  })
})
