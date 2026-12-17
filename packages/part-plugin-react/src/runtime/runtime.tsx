/**
 * React-only runtime helpers (`@migaia/part-plugin-react/runtime` equivalent in the POC): The ONLY
 * runtime file that imports `react`. Never imports `part-host` or `framework/studio/`.
 */
import {
  Component,
  startTransition,
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
  type ReactNode,
  type RefObject
} from 'react'
import {
  observerPool,
  registerTransitionRunner,
  type IObserverOptions,
  type IObserverSource
} from '@migaia/part-plugin-dom'
import {
  FormRuntime,
  type DeriveCache,
  type IAsyncDeriveSnapshot,
  type IExternalStore,
  type IFieldRuleText,
  type IFormRuntimeOptions,
  type IFormSnapshot,
  type IResourceSource,
  type ISnapshot,
  type Store
} from '@migaia/part-runtime'
import type { IModelConfig } from '@migaia/part-host'
import type { I18nRuntime } from '@migaia/part-runtime/shell'

export { useFormField, type IUseFormFieldResult } from './form-hooks.ts'
export {
  useIncrementalDerive,
  useStoreRowByKey,
  useStoreRowKeys,
  type IRowSubscribableStore,
  type IScheduledDeriveContext
} from './row-subscribe.ts'

registerTransitionRunner(startTransition)

/** Subscribes a React component to one selected slice of a built-in `Store`. */
export function useSelect<S, T>(store: Store<S>, select: (state: S) => T): T {
  return useSyncExternalStore(store.subscribe, () => select(store.get()))
}

/**
 * Subscribes a React component directly to an external `source` store (`{ getState, setState,
 * subscribe }`) through `useSyncExternalStore` with NO `Store` wrapper.
 */
export function useExternalSelect<S, T>(store: IExternalStore<S>, select: (state: S) => T): T {
  return useSyncExternalStore(store.subscribe, () => select(store.getState()))
}

/**
 * Instantiates a scoped store (`page`, `section`, or `part`) once per mounted component instance
 * and preserves the exact same reference across re-renders.
 */
export function useStoreInstance<T>(factory: () => T): T {
  /** Ref holding the lazily created store instance for this mount. */
  const ref = useRef<T | null>(null)
  if (ref.current === null) ref.current = factory()
  return ref.current
}

/**
 * Subscribes a React component to a resource snapshot and starts it: a `ResourceRead` loads once, a
 * `ResourceStream` connects while subscribed.
 */
export function useResource<T>(read: IResourceSource<T>): ISnapshot<T> {
  read.ensure()
  return useSyncExternalStore(read.subscribe, read.get)
}

/**
 * Subscribes a React component to a selected field of a resource snapshot (such as
 * `progress.upload` of a read or `connection.state` of a stream).
 */
export function useResourceSelect<T, R>(
  read: IResourceSource<T>,
  select: (snapshot: ISnapshot<T>) => R
): R {
  read.ensure()
  return useSyncExternalStore(read.subscribe, () => select(read.get()))
}

/** Creates a fresh translator callback bound to `i18n` so `[t]` hooks re-run on version changes. */
function createBoundTranslator(
  i18n: I18nRuntime,
  _version: number
): (key: string, args?: Readonly<Record<string, unknown>>) => string {
  return (key: string, args?: Readonly<Record<string, unknown>>) => i18n.t(key, args)
}

/**
 * Subscribes a React component to active i18n locale and catalog revisions and returns a
 * version-keyed translator function so downstream `useMemo([t])` and `useEffect([t])` re-run on
 * locale changes.
 */
export function useT(
  i18n: I18nRuntime
): (key: string, args?: Readonly<Record<string, unknown>>) => string {
  /** Monotonic revision token incremented on locale switches and lazy catalog loads. */
  const version = useSyncExternalStore(i18n.subscribe, i18n.getVersion, i18n.getVersion)
  return useMemo(() => createBoundTranslator(i18n, version), [i18n, version])
}

/** Subscribes a React component to the active i18n locale code. */
export function useLocale(i18n: I18nRuntime): string {
  return useSyncExternalStore(i18n.subscribe, i18n.getLocale, i18n.getLocale)
}

/** True when any own enumerable property differs via `Object.is` between `prev` and `next`. */
function shallowRecordChanged(
  prev: Readonly<Record<string, unknown>>,
  next: Readonly<Record<string, unknown>>
): boolean {
  for (const key of Object.keys(next)) {
    if (!Object.is(prev[key], next[key])) return true
  }
  return false
}

/**
 * Syncs a context-backing `Store` from one or more underlying stores without re-rendering the
 * providing node component.
 */
export function useSyncContextStore<T extends Readonly<Record<string, unknown>>>(
  target: Store<T>,
  readSnapshot: () => T,
  subscribeSources: (onChange: () => void) => () => void
): void {
  /** Ref holding the latest snapshot reader without recreating subscriptions. */
  const readRef = useRef(readSnapshot)
  readRef.current = readSnapshot
  useEffect(() => startContextSync(target, readRef, subscribeSources), [target, subscribeSources])
}

/** Copies the latest backing snapshot into `target` only when a field actually changed. */
function syncContextTarget<T extends Readonly<Record<string, unknown>>>(
  target: Store<T>,
  readRef: { readonly current: () => T }
): void {
  /** Latest snapshot of the backing stores. */
  const next = readRef.current()
  if (shallowRecordChanged(target.get(), next)) target.set(next)
}

/** Syncs `target` once, then on every source change; returns the unsubscribe. */
function startContextSync<T extends Readonly<Record<string, unknown>>>(
  target: Store<T>,
  readRef: { readonly current: () => T },
  subscribeSources: (onChange: () => void) => () => void
): () => void {
  syncContextTarget(target, readRef)
  return subscribeSources(() => syncContextTarget(target, readRef))
}

/**
 * Runs one async derive invocation: serves a cache hit, else marks `loading`, computes with an
 * `AbortController`, and drops results of superseded runs. Returns the abort cleanup.
 */
function startAsyncDerive<T>(
  computeRef: { readonly current: (signal: AbortSignal) => Promise<T> },
  seqRef: { current: number },
  cache: IAsyncDeriveCacheArg<T> | undefined,
  setSnapshot: (
    next: IAsyncDeriveSnapshot<T> | ((prev: IAsyncDeriveSnapshot<T>) => IAsyncDeriveSnapshot<T>)
  ) => void
): (() => void) | undefined {
  /** Cached value for the current key, if still fresh. */
  const hit = cache?.store.get(cache.key)
  if (hit?.hit === true) {
    setSnapshot({ status: 'ready', data: hit.value })
    return undefined
  }
  /** AbortController cancelled whenever `deps` change or the component unmounts. */
  const controller = new AbortController()
  /** Sequence token identifying this async derive invocation. */
  const seq = ++seqRef.current
  setSnapshot((prev) =>
    prev.data === undefined ? { status: 'loading' } : { status: 'loading', data: prev.data }
  )
  void computeRef.current(controller.signal).then(
    (data) =>
      settleAsyncDerive(controller, seq, seqRef, setSnapshot, { status: 'ready', data }, cache),
    (error: unknown) =>
      settleAsyncDerive(controller, seq, seqRef, setSnapshot, {
        status: 'error',
        error: error instanceof Error ? error : new Error(String(error), { cause: error })
      })
  )
  return () => controller.abort()
}

/**
 * Publishes a finished async derive result unless the run was aborted or superseded; caches `ready`
 * data.
 */
function settleAsyncDerive<T>(
  controller: AbortController,
  seq: number,
  seqRef: { readonly current: number },
  setSnapshot: (next: IAsyncDeriveSnapshot<T>) => void,
  result: IAsyncDeriveSnapshot<T>,
  cache?: IAsyncDeriveCacheArg<T>
): void {
  if (controller.signal.aborted || seq !== seqRef.current) return
  if (result.status === 'ready' && cache !== undefined)
    cache.store.set(cache.key, result.data as T, cache.ttl)
  setSnapshot(result)
}

/** Optional cache handle passed to `useAsyncDerive`. */
export type IAsyncDeriveCacheArg<T> = {
  readonly store: DeriveCache<T>
  readonly key: string
  readonly ttl?: number
}

/**
 * Evaluates an async derive with `AbortController` cancellation on superseded runs or unmount, plus
 * optional TTL cache lookup.
 */
export function useAsyncDerive<T>(
  compute: (signal: AbortSignal) => Promise<T>,
  deps: readonly unknown[],
  cache?: IAsyncDeriveCacheArg<T>
): IAsyncDeriveSnapshot<T> {
  /** Ref holding the latest compute callback to avoid stale closures. */
  const computeRef = useRef(compute)
  computeRef.current = compute
  /** Monotonic sequence counter dropping stale completions after superseding runs. */
  const seqRef = useRef(0)
  /** Reactive async derive snapshot (`loading` | `ready` | `error`). */
  const [snapshot, setSnapshot] = useState<IAsyncDeriveSnapshot<T>>(() => {
    if (cache !== undefined) {
      const hit = cache.store.get(cache.key)
      if (hit.hit) return { status: 'ready', data: hit.value }
    }
    return { status: 'loading' }
  })

  useEffect(
    () => startAsyncDerive(computeRef, seqRef, cache, setSnapshot),
    [cache?.key, cache?.ttl, ...deps]
  )

  return snapshot
}

/** Return value of `useFormModel` exposing snapshot fields and bound `FormRuntime` controls. */
export type IUseFormModelResult<T extends Readonly<Record<string, unknown>>> = IFormSnapshot<T> & {
  readonly runtime: FormRuntime<T>
  readonly setValue: <K extends keyof T & string>(field: K, value: T[K]) => void
  readonly getFormattedValue: <K extends keyof T & string>(field: K) => string
  readonly setInputValue: <K extends keyof T & string>(field: K, raw: string) => void
  readonly validate: () => Readonly<Record<string, string>>
  readonly submit: (handler?: (values: T) => void | Promise<void>) => Promise<boolean>
  readonly reset: (nextInitial?: Partial<T>) => void
}

/** Subscription of a hook given no i18n runtime: nothing changes, so nothing is ever notified. */
function subscribeNothing(): () => void {
  return noUnsubscribe
}

/** Unsubscribe of `subscribeNothing`. */
function noUnsubscribe(): void {}

/** Revision of a hook given no i18n runtime. */
function noVersion(): number {
  return 0
}

/**
 * Rule message language of `i18n` at revision `_version` (a new object per revision, so the form
 * rewrites its errors after a locale switch or a catalog load): its locale, and labels shown
 * through its catalogs.
 */
function i18nRuleText(i18n: I18nRuntime | undefined, _version: number): IFieldRuleText | undefined {
  if (i18n === undefined) return undefined
  return { locale: i18n.getLocale(), label: (label: string) => i18n.t(label) }
}

/**
 * Rule message language of the app's `i18n` runtime for any form engine (built-in `useFormModel`,
 * `form-rhf`): a new object after every locale switch or catalog load, so the caller rewrites the
 * errors it shows. Undefined without an i18n runtime (English rules, labels as written).
 */
export function useI18nRuleText(i18n: I18nRuntime | undefined): IFieldRuleText | undefined {
  /** Locale and catalog revision of `i18n`; 0 without one. */
  const version = useSyncExternalStore(
    i18n?.subscribe ?? subscribeNothing,
    i18n?.getVersion ?? noVersion,
    i18n?.getVersion ?? noVersion
  )
  return useMemo(() => i18nRuleText(i18n, version), [i18n, version])
}

/**
 * React hook owning a `FormRuntime` for a `defineModel` schema, with optional dirty-state
 * `beforeunload` leave prompt.
 */
export function useFormModel<T extends Readonly<Record<string, unknown>> = Record<string, unknown>>(
  modelId: string,
  config: IModelConfig,
  options?: IFormRuntimeOptions<T> & {
    readonly leavePrompt?: boolean | string
    /** App i18n runtime; built-in rule messages then follow its locale and catalogs. */
    readonly i18n?: I18nRuntime
  }
): IUseFormModelResult<T> {
  /** App i18n runtime the rule messages follow, if any. */
  const i18n = options?.i18n
  /** Rule message language of `i18n` at its current revision. */
  const ruleText = useI18nRuleText(i18n)
  /** Stable `FormRuntime` instance for the lifetime of the component mount. */
  const runtime = useStoreInstance(
    () =>
      new FormRuntime<T>(modelId, config, { ...options, ruleText: ruleText ?? options?.ruleText })
  )
  useEffect(() => {
    if (ruleText !== undefined) runtime.setRuleText(ruleText)
  }, [runtime, ruleText])
  /** Current reactive form snapshot. */
  const snapshot = useSyncExternalStore(runtime.subscribe, runtime.getSnapshot)
  /** Optional leave-prompt message or enable flag. */
  const leavePrompt = options?.leavePrompt
  useEffect(() => {
    if (!leavePrompt) return
    return runtime.attachLeavePrompt(typeof leavePrompt === 'string' ? leavePrompt : undefined)
  }, [runtime, leavePrompt])
  return {
    ...snapshot,
    runtime,
    setValue: (field, value) => runtime.setValue(field, value),
    getFormattedValue: (field) => runtime.getFormattedValue(field),
    setInputValue: (field, raw) => runtime.setInputValue(field, raw),
    validate: () => runtime.validate(),
    submit: (handler) => runtime.submit(handler),
    reset: (nextInitial) => runtime.reset(nextInitial)
  }
}

/**
 * Observes `source` on `el`, always calling the latest handler held in `latest`; returns the
 * disconnect.
 */
function observeLatest(
  el: Element | null,
  source: IObserverSource,
  latest: { readonly current: (detail: unknown) => void },
  options: IObserverOptions | undefined
): () => void {
  return observerPool.observe(el, source, (detail) => latest.current(detail), options)
}

/**
 * Attaches a browser-native observer, window, or media-query source to a DOM ref; starts/stops with
 * `options.enabled`.
 */
export function useObserverEvent(
  ref: RefObject<Element | null>,
  source: IObserverSource,
  handler: (detail: unknown) => void,
  options?: IObserverOptions
): void {
  /** Ref tracking the latest event callback without re-attaching the observer. */
  const latest = useRef(handler)
  latest.current = handler
  useEffect(() => {
    if (options?.enabled === false) return
    /** Observed DOM element (optional for window-level and media-query sources). */
    const el = ref.current
    if (!el && source !== 'window-resize' && source !== 'window-scroll' && source !== 'media-query')
      return
    return observeLatest(el, source, latest, options)
  }, [ref, source, options?.threshold, options?.rootMargin, options?.query, options?.enabled])
}

/** Canvas draw callback signature passed to `useCanvas`. */
export type ICanvasDrawFn = (
  ctx: CanvasRenderingContext2D,
  frame: {
    readonly time: number
    readonly width: number
    readonly height: number
    readonly pixelRatio: number
  }
) => void

/** Owns DPR resizing, ResizeObserver subscription, and optional rAF loop for one canvas element. */
class CanvasController {
  /** Managed HTMLCanvasElement. */
  readonly #canvas: HTMLCanvasElement
  /** 2D rendering context obtained from `#canvas`. */
  readonly #ctx: CanvasRenderingContext2D
  /** Ref holding the latest draw callback. */
  readonly #drawRef: RefObject<ICanvasDrawFn>
  /** Unsubscribe callback for ResizeObserver. */
  #stopResize: (() => void) | undefined
  /** Active `requestAnimationFrame` handle when animation is enabled. */
  #rafId: number | undefined

  /** Starts observing and drawing on `canvas`. */
  constructor(
    canvas: HTMLCanvasElement,
    ctx: CanvasRenderingContext2D,
    drawRef: RefObject<ICanvasDrawFn>,
    animate: boolean
  ) {
    this.#canvas = canvas
    this.#ctx = ctx
    this.#drawRef = drawRef
    this.#stopResize = observerPool.observe(canvas, 'resize', this.#onResize)
    this.#renderFrame(performance.now())
    if (animate) this.#rafId = requestAnimationFrame(this.#tick)
  }

  /** Renders a single frame sized to device pixel ratio. */
  #renderFrame(time: number): void {
    /** Current display pixel ratio. */
    const dpr = window.devicePixelRatio || 1
    /** Backing store pixel width. */
    const width = Math.max(1, Math.round(this.#canvas.clientWidth * dpr))
    /** Backing store pixel height. */
    const height = Math.max(1, Math.round(this.#canvas.clientHeight * dpr))
    if (this.#canvas.width !== width || this.#canvas.height !== height) {
      this.#canvas.width = width
      this.#canvas.height = height
    }
    this.#drawRef.current(this.#ctx, { time, width, height, pixelRatio: dpr })
  }

  /** Redraws on element resize. */
  #onResize = (): void => {
    this.#renderFrame(performance.now())
  }

  /** Advances the continuous rAF animation loop. */
  #tick = (time: number): void => {
    this.#renderFrame(time)
    this.#rafId = requestAnimationFrame(this.#tick)
  }

  /** Stops resize observation and cancels any pending animation frame. */
  dispose = (): void => {
    this.#stopResize?.()
    this.#stopResize = undefined
    if (this.#rafId !== undefined) {
      cancelAnimationFrame(this.#rafId)
      this.#rafId = undefined
    }
  }
}

/**
 * Shared canvas hook (`part-plugin-graphics` equivalent): DPR sizing + ResizeObserver + optional
 * rAF loop.
 */
export function useCanvas(
  draw: ICanvasDrawFn,
  options?: { readonly animate?: boolean; readonly deps?: readonly unknown[] }
): RefObject<HTMLCanvasElement | null> {
  /** Canvas DOM element ref returned to the caller. */
  const ref = useRef<HTMLCanvasElement | null>(null)
  /** Latest draw callback ref. */
  const drawRef = useRef(draw)
  drawRef.current = draw
  useEffect(() => {
    /** Active canvas element. */
    const canvas = ref.current
    if (!canvas) return
    /** 2D canvas rendering context. */
    const ctx = canvas.getContext('2d')
    if (!ctx) return
    /** Active controller managing DPR sizing and rAF ticks. */
    const controller = new CanvasController(canvas, ctx, drawRef, options?.animate === true)
    return controller.dispose
  }, [options?.animate, ...(options?.deps ?? [])])
  return ref
}

/** Props accepted by `NodeErrorBoundary`. */
export type INodeErrorBoundaryProps = {
  readonly fallbackText?: string
  readonly children: ReactNode
}

/** Error boundary component emitted for nodes declaring a `boundary` layer. */
export class NodeErrorBoundary extends Component<
  INodeErrorBoundaryProps,
  { readonly error?: Error }
> {
  /** Initializes clean boundary state. */
  constructor(props: INodeErrorBoundaryProps) {
    super(props)
    this.state = {}
  }

  /** Captures render errors into boundary state. */
  static getDerivedStateFromError(error: Error): { readonly error: Error } {
    return { error }
  }

  /** Renders fallback message on error or children normally. */
  render(): ReactNode {
    if (this.state.error) {
      return (
        <div className="rounded-md border border-destructive/40 bg-destructive/10 p-3 text-xs text-destructive">
          {this.props.fallbackText ?? this.state.error.message}
        </div>
      )
    }
    return this.props.children
  }
}
