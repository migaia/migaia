/**
 * Minimal React hooks, form controller hooks, built-in fallback router, and error boundary runtime
 * (`@migaia/part-plugin-react/runtime`) imported ONLY by generated React code. Depends strictly on
 * `@migaia/part-runtime` + `react` (zero `@migaia/part-host`, zero metadata interpreter).
 */
import {
  Component,
  createContext,
  createElement,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
  type ComponentType,
  type ErrorInfo,
  type ReactNode,
  type RefObject
} from 'react'
import {
  observerPool,
  type FormRuntime,
  type I18nRuntime,
  type IFormFieldConfig,
  type IFormSnapshot,
  type IObserverOptions,
  type IObserverSource,
  type IResourceSnapshot,
  type ResourceRead,
  type Store,
  type SubscriptionResource
} from '@migaia/part-runtime'

/** Subscribes a generated node component to one selected slice of a `Store`. */
export function useSelect<S extends Record<string, unknown>, V>(
  store: Store<S>,
  select: (state: S) => V
): V {
  /** Stable subscribe callback. */
  const subscribe = useCallback((cb: () => void) => store.subscribe(cb), [store])
  /** Stable snapshot reader. */
  const getSnapshot = useCallback(() => select(store.get()), [store, select])
  return useSyncExternalStore(subscribe, getSnapshot, getSnapshot)
}

/** Subscribes a generated node component to a `ResourceRead` snapshot. */
export function useResource<T>(read: ResourceRead<T>): IResourceSnapshot<T> {
  /** Stable subscribe callback. */
  const subscribe = useCallback((cb: () => void) => read.subscribe(cb), [read])
  /** Stable snapshot reader. */
  const getSnapshot = useCallback(() => read.get(), [read])
  return useSyncExternalStore(subscribe, getSnapshot, getSnapshot)
}

/** Subscribes a callback to every `ResourceRead` handle in `reads` and returns a combined disposer. */
function subscribeReadGroup(
  reads: readonly ResourceRead<unknown>[],
  listener: () => void
): () => void {
  /** Unsubscribe disposers collected in O(n). */
  const disposers: (() => void)[] = []
  for (const read of reads) disposers.push(read.subscribe(listener))
  return () => {
    for (const dispose of disposers) dispose()
  }
}

/** Checks whether all snapshot slots in `next` are `Object.is`-identical to `prev`. */
function sameSnapshotArray(
  prev: readonly IResourceSnapshot<unknown>[] | undefined,
  next: readonly IResourceSnapshot<unknown>[]
): boolean {
  if (!prev || prev.length !== next.length) return false
  for (let i = 0; i < next.length; i += 1) {
    if (!Object.is(prev[i], next[i])) return false
  }
  return true
}

/**
 * Subscribes a generated node component to a parallel group of `ResourceRead` handles (`builtin`
 * engine equivalent of TanStack `useQueries` / ahooks parallel `useRequest`).
 */
export function useResources(
  reads: readonly ResourceRead<unknown>[]
): readonly IResourceSnapshot<unknown>[] {
  /** Cached snapshot array preserving referential stability for `useSyncExternalStore`. */
  const cacheRef = useRef<readonly IResourceSnapshot<unknown>[] | undefined>(undefined)
  /** Stable subscribe callback across the group. */
  const subscribe = useCallback((cb: () => void) => subscribeReadGroup(reads, cb), [reads])
  /** Stable snapshot array reader returning cached array when unchanged. */
  const getSnapshot = useCallback((): readonly IResourceSnapshot<unknown>[] => {
    /** Collected current snapshots for every read in order. */
    const next: IResourceSnapshot<unknown>[] = []
    for (const read of reads) next.push(read.get())
    if (sameSnapshotArray(cacheRef.current, next)) return cacheRef.current!
    cacheRef.current = next
    return next
  }, [reads])
  return useSyncExternalStore(subscribe, getSnapshot, getSnapshot)
}

/** Subscribes a generated node component to a streaming `SubscriptionResource` (`ws`/`sse`). */
export function useSubscription<T>(stream: SubscriptionResource<T>): IResourceSnapshot<T> {
  /** Stable subscribe callback. */
  const subscribe = useCallback((cb: () => void) => stream.subscribe(cb), [stream])
  /** Stable snapshot reader. */
  const getSnapshot = useCallback(() => stream.get(), [stream])
  return useSyncExternalStore(subscribe, getSnapshot, getSnapshot)
}

/** Reactive form controller result returned by `useForm(form)`. */
export type IUseFormResult = {
  /** Full immutable `FormRuntime` snapshot. */
  readonly snapshot: IFormSnapshot
  /** Ordered field configurations. */
  readonly fields: readonly IFormFieldConfig[]
  /** Visible field names respecting `when` predicates. */
  readonly visibleFields: readonly string[]
  /** Current field values keyed by field name. */
  readonly values: Readonly<Record<string, unknown>>
  /** Active validation error messages keyed by field name. */
  readonly errors: Readonly<Record<string, string | undefined>>
  /** Touched flags keyed by field name. */
  readonly touched: Readonly<Record<string, boolean>>
  /** Per-field async validating flags. */
  readonly validating: Readonly<Record<string, boolean>>
  /** True when all visible fields pass validation. */
  readonly isValid: boolean
  /** True while any async validator is in flight. */
  readonly isValidating: boolean
  /** True while `submit(onValid)` callback is executing. */
  readonly isSubmitting: boolean
  /** Number of submit attempts since creation or reset. */
  readonly submitCount: number
  /** Sets one field value and triggers validation. */
  readonly setValue: (name: string, value: unknown) => void
  /** Sets multiple field values in one batch. */
  readonly setValues: (patch: Readonly<Record<string, unknown>>) => void
  /** Marks a field touched and validates it. */
  readonly touch: (name: string) => void
  /** Dynamically appends or inserts a field. */
  readonly addField: (field: IFormFieldConfig, index?: number) => void
  /** Dynamically removes a field by name. */
  readonly removeField: (name: string) => void
  /** Reorders a field from `fromIndex` to `toIndex`. */
  readonly reorderField: (fromIndex: number, toIndex: number) => void
  /** Replaces the field configuration list. */
  readonly setFields: (fields: readonly IFormFieldConfig[]) => void
  /** Validates a single field (sync + async). */
  readonly validateField: (name: string) => Promise<string | undefined>
  /** Validates all visible fields (sync + async). */
  readonly validate: () => Promise<boolean>
  /** Validates and invokes `onValid` only when the form is valid. */
  readonly submit: (
    onValid: (values: Readonly<Record<string, unknown>>) => void | Promise<void>
  ) => Promise<boolean>
  /** Resets form fields, values, and errors. */
  readonly reset: (nextValues?: Readonly<Record<string, unknown>>) => void
}

/** No-op unsubscribe helper used when an optional `FormRuntime` is absent. */
function noopSubscribe(): () => void {
  return noopUnsubscribe
}

/** No-op disposer function. */
function noopUnsubscribe(): void {
  // Intentionally empty.
}

/** Named handle implementing `IUseFormResult` with young class-field forwarding callbacks. */
class FormControllerHandle implements IUseFormResult {
  /** Underlying `FormRuntime` instance. */
  readonly #form: FormRuntime
  /** Full immutable snapshot. */
  readonly snapshot: IFormSnapshot
  /** Ordered field configurations. */
  readonly fields: readonly IFormFieldConfig[]
  /** Visible field names. */
  readonly visibleFields: readonly string[]
  /** Current field values. */
  readonly values: Readonly<Record<string, unknown>>
  /** Active field errors. */
  readonly errors: Readonly<Record<string, string | undefined>>
  /** Touched state per field. */
  readonly touched: Readonly<Record<string, boolean>>
  /** Async validating flags per field. */
  readonly validating: Readonly<Record<string, boolean>>
  /** Overall validity flag. */
  readonly isValid: boolean
  /** True while any async validator is in flight. */
  readonly isValidating: boolean
  /** True while submit callback is executing. */
  readonly isSubmitting: boolean
  /** Total submit attempts. */
  readonly submitCount: number

  /** Sets one field value on the underlying form runtime. */
  readonly setValue = (name: string, value: unknown): void => {
    this.#form.setValue(name, value)
  }

  /** Applies a batch of field values on the underlying form runtime. */
  readonly setValues = (patch: Readonly<Record<string, unknown>>): void => {
    this.#form.setValues(patch)
  }

  /** Marks one field as touched. */
  readonly touch = (name: string): void => {
    this.#form.touch(name)
  }

  /** Dynamically adds a field configuration. */
  readonly addField = (field: IFormFieldConfig, index?: number): void => {
    this.#form.addField(field, index)
  }

  /** Dynamically removes a field by name. */
  readonly removeField = (name: string): void => {
    this.#form.removeField(name)
  }

  /** Reorders a field from `fromIndex` to `toIndex`. */
  readonly reorderField = (fromIndex: number, toIndex: number): void => {
    this.#form.reorderField(fromIndex, toIndex)
  }

  /** Replaces the form's field list. */
  readonly setFields = (fields: readonly IFormFieldConfig[]): void => {
    this.#form.setFields(fields)
  }

  /** Validates one field (sync + async). */
  readonly validateField = (name: string): Promise<string | undefined> => {
    return this.#form.validateField(name)
  }

  /** Validates all visible fields (sync + async). */
  readonly validate = (): Promise<boolean> => {
    return this.#form.validate()
  }

  /** Runs validation and invokes `onValid` only when valid. */
  readonly submit = (
    onValid: (values: Readonly<Record<string, unknown>>) => void | Promise<void>
  ): Promise<boolean> => {
    return this.#form.submit(onValid)
  }

  /** Resets form fields, values, and errors. */
  readonly reset = (nextValues?: Readonly<Record<string, unknown>>): void => {
    this.#form.reset(nextValues)
  }

  /** Creates a snapshot-bound controller handle for `useForm`. */
  constructor(form: FormRuntime, snapshot: IFormSnapshot) {
    this.#form = form
    this.snapshot = snapshot
    this.fields = snapshot.fields
    this.visibleFields = snapshot.visibleFields
    this.values = snapshot.values
    this.errors = snapshot.errors
    this.touched = snapshot.touched
    this.validating = snapshot.validating
    this.isValid = snapshot.isValid
    this.isValidating = snapshot.isValidating
    this.isSubmitting = snapshot.isSubmitting
    this.submitCount = snapshot.submitCount
  }
}

/** Subscribes a React component to a `FormRuntime` and exposes reactive state + controller actions. */
export function useForm(form: FormRuntime): IUseFormResult {
  /** Stable subscribe callback. */
  const subscribe = useCallback((cb: () => void) => form.subscribe(cb), [form])
  /** Stable snapshot reader. */
  const getSnapshot = useCallback(() => form.get(), [form])
  /** Current reactive form snapshot. */
  const snapshot = useSyncExternalStore(subscribe, getSnapshot, getSnapshot)

  return useMemo<IUseFormResult>(() => new FormControllerHandle(form, snapshot), [form, snapshot])
}

/** Subscribes to one field's validation error string on `form` (`{ $error: "<field>" }`). */
export function useFormError(form: FormRuntime | undefined, field: string): string | undefined {
  /** Stable subscribe callback handling optional form absence. */
  const subscribe = useCallback(
    (cb: () => void) => (form ? form.subscribe(cb) : noopSubscribe()),
    [form]
  )
  /** Stable error message reader for `field`. */
  const getSnapshot = useCallback(() => form?.get().errors[field], [form, field])
  return useSyncExternalStore(subscribe, getSnapshot, getSnapshot)
}

/** Subscribes to overall form validity (`{ $valid: true }`). */
export function useFormValid(form: FormRuntime | undefined): boolean {
  /** Stable subscribe callback handling optional form absence. */
  const subscribe = useCallback(
    (cb: () => void) => (form ? form.subscribe(cb) : noopSubscribe()),
    [form]
  )
  /** Stable validity flag reader. */
  const getSnapshot = useCallback(() => (form ? form.get().isValid : true), [form])
  return useSyncExternalStore(subscribe, getSnapshot, getSnapshot)
}

/** Scoped form registry value carried by `FormProvider` to descendant nodes. */
type IFormScopeValue = {
  /** Nearest enclosing `FormRuntime`. */
  readonly current: FormRuntime | undefined
  /** Named ancestor forms indexed by form id for O(1) lookup. */
  readonly byId: ReadonlyMap<string, FormRuntime>
}

/** Empty default form scope. */
const EMPTY_FORM_SCOPE: IFormScopeValue = {
  current: undefined,
  byId: new Map<string, FormRuntime>()
}

/** React Context propagating active `FormRuntime` instances down a page subtree. */
const FormScopeContext = createContext<IFormScopeValue>(EMPTY_FORM_SCOPE)

/** Props accepted by `FormProvider`. */
export type IFormProviderProps = {
  /** Active `FormRuntime` provided to descendants. */
  readonly form: FormRuntime
  /** Optional form identifier matching `{ $error, form: "<id>" }` / `{ $valid, form: "<id>" }`. */
  readonly formId?: string
  /** Descendant subtree. */
  readonly children?: ReactNode
}

/** Provides an active `FormRuntime` (and optional named id) to descendant generated nodes. */
export function FormProvider({ form, formId, children }: IFormProviderProps): ReactNode {
  /** Parent form scope for nested forms. */
  const parent = useContext(FormScopeContext)
  /** Derived scope value merging `formId` into parent lookup map. */
  const scope = useMemo<IFormScopeValue>(() => {
    if (!formId) return { current: form, byId: parent.byId }
    /** Extended named form lookup map. */
    const nextMap = new Map(parent.byId)
    nextMap.set(formId, form)
    return { current: form, byId: nextMap }
  }, [form, formId, parent.byId])

  return createElement(FormScopeContext.Provider, { value: scope }, children)
}

/** Resolves the nearest enclosing `FormRuntime`, or a named ancestor form when `formId` is given. */
export function useActiveForm(formId?: string): FormRuntime | undefined {
  /** Active form scope from nearest `FormProvider`. */
  const scope = useContext(FormScopeContext)
  if (formId) return scope.byId.get(formId) ?? scope.current
  return scope.current
}

/** Returns a reactive translator bound to `i18n` that re-renders only when the locale changes. */
export function useT(
  i18n: I18nRuntime
): (key: string, args?: Readonly<Record<string, unknown>>) => string {
  /** Stable subscribe callback. */
  const subscribe = useCallback((cb: () => void) => i18n.subscribe(cb), [i18n])
  /** Stable locale snapshot reader. */
  const getLocale = useCallback(() => i18n.getLocale(), [i18n])
  /** Active locale subscription trigger. */
  const locale = useSyncExternalStore(subscribe, getLocale, getLocale)
  return useCallback(
    (key: string, args?: Readonly<Record<string, unknown>>) => {
      void locale
      return i18n.t(key, args)
    },
    [i18n, locale]
  )
}

/** Subscribes to the active BCP-47 locale tag on `i18n`. */
export function useLocale(i18n: I18nRuntime): string {
  /** Stable subscribe callback. */
  const subscribe = useCallback((cb: () => void) => i18n.subscribe(cb), [i18n])
  /** Stable locale reader. */
  const getLocale = useCallback(() => i18n.getLocale(), [i18n])
  return useSyncExternalStore(subscribe, getLocale, getLocale)
}

/**
 * Attaches an `ObserverPool` subscription (`visible`/`hidden`/`reach-end`/`resize`/`mutate`) to a
 * ref.
 */
export function useObserverEvent(
  ref: RefObject<Element | null>,
  source: IObserverSource,
  handler: (detail: unknown) => void,
  options?: IObserverOptions
): void {
  useEffect(() => {
    /** Observed DOM element. */
    const el = ref.current
    if (!el) return undefined
    return observerPool.observe(el, source, handler, options)
  }, [ref, source, handler, options])
}

/** Options for the canvas/GPU drawing hook. */
export type IUseCanvasOptions = {
  readonly draw: (ctx: CanvasRenderingContext2D, width: number, height: number, dt: number) => void
  readonly animate?: boolean
}

/** Owns DPR-aware canvas sizing, ResizeObserver, and rAF loop without local function declarations. */
class CanvasRenderController {
  /** Mounted canvas element. */
  readonly #canvas: HTMLCanvasElement
  /** 2D drawing context. */
  readonly #ctx: CanvasRenderingContext2D
  /** Ref holding the latest draw callback. */
  readonly #drawRef: RefObject<
    (ctx: CanvasRenderingContext2D, width: number, height: number, dt: number) => void
  >
  /** Whether continuous rAF animation is enabled. */
  readonly #animate: boolean
  /** Active animation frame id. */
  #rafId: number | undefined
  /** Last frame timestamp in ms. */
  #lastTime: number
  /** ResizeObserver instance when supported. */
  readonly #ro: ResizeObserver | undefined

  /** Starts rendering and observes container resize events. */
  constructor(
    canvas: HTMLCanvasElement,
    ctx: CanvasRenderingContext2D,
    drawRef: RefObject<
      (ctx: CanvasRenderingContext2D, width: number, height: number, dt: number) => void
    >,
    animate: boolean
  ) {
    this.#canvas = canvas
    this.#ctx = ctx
    this.#drawRef = drawRef
    this.#animate = animate
    this.#lastTime = performance.now()
    this.#ro =
      typeof ResizeObserver === 'undefined'
        ? undefined
        : new ResizeObserver(() => {
            if (!this.#animate) this.#render(performance.now())
          })
    this.#ro?.observe(canvas)
    this.#render(performance.now())
  }

  /** Resizes backing store to physical DPR and draws one frame. */
  #render(now: number): void {
    /** Device pixel ratio. */
    const dpr = globalThis.devicePixelRatio || 1
    /** Logical layout dimensions. */
    const rect = this.#canvas.getBoundingClientRect()
    /** Physical width in pixels. */
    const w = Math.max(1, Math.round(rect.width * dpr))
    /** Physical height in pixels. */
    const h = Math.max(1, Math.round(rect.height * dpr))
    if (this.#canvas.width !== w || this.#canvas.height !== h) {
      this.#canvas.width = w
      this.#canvas.height = h
    }
    this.#ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
    this.#drawRef.current(this.#ctx, rect.width, rect.height, now - this.#lastTime)
    this.#lastTime = now
    if (this.#animate) this.#rafId = requestAnimationFrame((ts) => this.#render(ts))
  }

  /** Cancels animation frame and disconnects ResizeObserver. */
  dispose(): void {
    if (this.#rafId !== undefined) cancelAnimationFrame(this.#rafId)
    this.#ro?.disconnect()
  }
}

/** Manages a DPR-aware `<canvas>` with ResizeObserver and optional rAF animation loop. */
export function useCanvas(options: IUseCanvasOptions): RefObject<HTMLCanvasElement | null> {
  /** Canvas DOM element reference. */
  const ref = useRef<HTMLCanvasElement | null>(null)
  /** Latest draw callback stored in ref to avoid tearing down observers on re-render. */
  const drawRef = useRef(options.draw)
  drawRef.current = options.draw

  useEffect(() => {
    /** Mounted canvas element. */
    const canvas = ref.current
    if (!canvas) return undefined
    /** 2D drawing context. */
    const ctx = canvas.getContext('2d')
    if (!ctx) return undefined
    /** Controller owning the resize observer and rAF loop. */
    const controller = new CanvasRenderController(canvas, ctx, drawRef, Boolean(options.animate))
    return () => controller.dispose()
  }, [options.animate])

  return ref
}

/** Props for `NodeErrorBoundary`. */
export type INodeErrorBoundaryProps = {
  readonly fallbackText?: string
  readonly children?: ReactNode
}

/** State of `NodeErrorBoundary`. */
type INodeErrorBoundaryState = { readonly error?: Error }

/** Per-node React ErrorBoundary generated when metadata declares `boundary`. */
export class NodeErrorBoundary extends Component<INodeErrorBoundaryProps, INodeErrorBoundaryState> {
  /** Component state holding any caught render error. */
  override state: INodeErrorBoundaryState = {}

  /** Captures render errors into local fallback state. */
  static getDerivedStateFromError(error: Error): INodeErrorBoundaryState {
    return { error }
  }

  /** Reports caught errors for diagnostics without crashing sibling nodes. */
  override componentDidCatch(_error: Error, _info: ErrorInfo): void {
    // Error captured in boundary state.
  }

  /** Renders children or a compact error fallback box. */
  override render(): ReactNode {
    if (this.state.error) {
      return (
        <div
          role="alert"
          style={{ padding: 12, border: '1px solid #ef4444', borderRadius: 6, color: '#b91c1c' }}
        >
          {this.props.fallbackText ?? this.state.error.message}
        </div>
      )
    }
    return this.props.children
  }
}

/** Built-in fallback location snapshot for standalone projects without `@migaia/part-plugin-router`. */
export type IBuiltinRouterLocation = {
  readonly pathname: string
  readonly search: string
  readonly hash: string
}

/** Built-in fallback route guard context. */
export type IBuiltinRouteGuardContext = {
  readonly to: string
  readonly from: string
  readonly params: Readonly<Record<string, string>>
  readonly context: Readonly<Record<string, unknown>>
}

/** Built-in fallback route record matching `@migaia/part-plugin-router`'s `IRouteRecord`. */
export type IBuiltinRouteRecord = {
  readonly id: string
  readonly path: string
  readonly component: ComponentType<Record<string, never>>
  readonly parent?: string
  readonly guard?: (
    ctx: IBuiltinRouteGuardContext
  ) => boolean | string | void | Promise<boolean | string | void>
  readonly dynamic?: boolean
}

/** Built-in fallback `AppRouter` props matching `@migaia/part-plugin-router`'s `IAppRouterProps`. */
export type IBuiltinAppRouterProps = {
  readonly routes: readonly IBuiltinRouteRecord[]
  readonly initialPath?: string
  readonly mode?: 'browser' | 'hash' | 'memory'
  readonly basepath?: string
  readonly context?: Readonly<Record<string, unknown>>
  readonly contextEngine?: 'react' | 'tanstack'
  readonly notFound?: ComponentType<{ readonly pathname: string }>
}

/** Built-in route match outcome. */
export type IBuiltinRouteMatch = {
  readonly matched: boolean
  readonly params: Readonly<Record<string, string>>
  readonly pathname: string
}

/** Internal state value carried by the standalone built-in router context. */
type IBuiltinRouterBridge = {
  readonly location: IBuiltinRouterLocation
  readonly params: Readonly<Record<string, string>>
  readonly context: Readonly<Record<string, unknown>>
  readonly navigate: (to: string, options?: { readonly replace?: boolean }) => Promise<boolean>
  readonly registerRoute: (route: IBuiltinRouteRecord) => void
  readonly renderOutlet: () => ReactNode
}

/** Empty frozen params object. */
const EMPTY_ROUTE_PARAMS: Readonly<Record<string, string>> = Object.freeze({})
/** Empty frozen context object. */
const EMPTY_ROUTE_CONTEXT: Readonly<Record<string, unknown>> = Object.freeze({})

/** React Context carrying the standalone built-in router bridge. */
const BuiltinRouterContext = createContext<IBuiltinRouterBridge | undefined>(undefined)

/** Active standalone bridge holder for imperative `builtinNavigate` / `builtinRegisterDynamicRoute`. */
let activeBuiltinBridge: IBuiltinRouterBridge | undefined

/** Normalizes a pathname by collapsing duplicate slashes and keeping `'/'`. */
function normalizeBuiltinPath(raw: string): string {
  /** Path portion without query or hash. */
  let path = raw.trim()
  /** Query delimiter index. */
  const qIdx = path.indexOf('?')
  if (qIdx >= 0) path = path.slice(0, qIdx)
  /** Hash delimiter index. */
  const hIdx = path.indexOf('#')
  if (hIdx >= 0) path = path.slice(0, hIdx)
  if (path === '' || path === '/') return '/'
  if (!path.startsWith('/')) path = `/${path}`
  /** Non-empty segments. */
  const segs: string[] = []
  for (const s of path.split('/')) {
    if (s.length > 0) segs.push(s)
  }
  return segs.length === 0 ? '/' : `/${segs.join('/')}`
}

/** Parses a URL string into `{ pathname, search, hash }`. */
function parseBuiltinLocation(input: string): IBuiltinRouterLocation {
  /** Index of hash delimiter. */
  const hashIdx = input.indexOf('#')
  /** Hash portion. */
  const hash = hashIdx >= 0 ? input.slice(hashIdx) : ''
  /** Portion before hash. */
  const beforeHash = hashIdx >= 0 ? input.slice(0, hashIdx) : input
  /** Index of query delimiter. */
  const searchIdx = beforeHash.indexOf('?')
  /** Query portion. */
  const search = searchIdx >= 0 ? beforeHash.slice(searchIdx) : ''
  /** Raw pathname portion. */
  const rawPath = searchIdx >= 0 ? beforeHash.slice(0, searchIdx) : beforeHash
  return { pathname: normalizeBuiltinPath(rawPath), search, hash }
}

/** Matches a `:param` / `$param` / `*` route pattern against a pathname in O(n). */
export function builtinMatchRoutePattern(pattern: string, pathname: string): IBuiltinRouteMatch {
  /** Normalized pathname. */
  const normPath = normalizeBuiltinPath(pathname)
  /** Normalized pattern. */
  const normPat = normalizeBuiltinPath(pattern)
  /** Pattern segments. */
  const patSegs = normPat === '/' ? [] : normPat.slice(1).split('/')
  /** Path segments. */
  const pathSegs = normPath === '/' ? [] : normPath.slice(1).split('/')
  /** Extracted parameters. */
  const params: Record<string, string> = {}

  for (let i = 0; i < patSegs.length; i += 1) {
    /** Current pattern segment. */
    const pSeg = patSegs[i]
    if (pSeg === '*' || pSeg === '$') {
      params['*'] = pathSegs.slice(i).join('/')
      return { matched: true, params, pathname: normPath }
    }
    if (i >= pathSegs.length) return { matched: false, params: {}, pathname: normPath }
    if ((pSeg.startsWith(':') || pSeg.startsWith('$')) && pSeg.length > 1) {
      try {
        params[pSeg.slice(1)] = decodeURIComponent(pathSegs[i])
      } catch {
        params[pSeg.slice(1)] = pathSegs[i]
      }
    } else if (pSeg !== pathSegs[i]) {
      return { matched: false, params: {}, pathname: normPath }
    }
  }
  if (patSegs.length !== pathSegs.length) return { matched: false, params: {}, pathname: normPath }
  return { matched: true, params, pathname: normPath }
}

/** Resolves effective full path for `route` along its `parent` chain with O(n) memoization. */
function resolveBuiltinFullPath(
  route: IBuiltinRouteRecord,
  byId: ReadonlyMap<string, IBuiltinRouteRecord>,
  memo: Map<string, string>,
  visiting: Set<string>
): string {
  /** Cached resolved full path. */
  const cached = memo.get(route.id)
  if (cached !== undefined) return cached
  /** Own normalized path. */
  const own = normalizeBuiltinPath(route.path)
  if (!route.parent || route.parent === route.id || visiting.has(route.id)) {
    memo.set(route.id, own)
    return own
  }
  /** Parent route record. */
  const parent = byId.get(route.parent)
  if (!parent) {
    memo.set(route.id, own)
    return own
  }
  visiting.add(route.id)
  /** Parent resolved full path. */
  const parentFull = resolveBuiltinFullPath(parent, byId, memo, visiting)
  visiting.delete(route.id)
  /** Effective combined path (avoids doubling when `own` already starts with `parentFull`). */
  const full =
    parentFull === '/'
      ? own
      : own === '/'
        ? parentFull
        : own === parentFull || own.startsWith(`${parentFull}/`)
          ? own
          : normalizeBuiltinPath(`${parentFull}/${own.slice(1)}`)
  memo.set(route.id, full)
  return full
}

/** Matches the best route and its ancestor chain in O(n). */
function matchBuiltinChain(
  routes: readonly IBuiltinRouteRecord[],
  pathname: string
):
  | {
      readonly chain: readonly IBuiltinRouteRecord[]
      readonly params: Readonly<Record<string, string>>
    }
  | undefined {
  /** Normalized pathname. */
  const norm = normalizeBuiltinPath(pathname)
  /** Route lookup map. */
  const byId = new Map<string, IBuiltinRouteRecord>()
  for (const r of routes) byId.set(r.id, r)
  /** Memoized effective full paths per route id. */
  const fullPaths = new Map<string, string>()
  /** Cycle guard for parent-chain resolution. */
  const visiting = new Set<string>()
  /** Best matched leaf route. */
  let best: IBuiltinRouteRecord | undefined
  /** Params for best matched route. */
  let bestParams: Readonly<Record<string, string>> = EMPTY_ROUTE_PARAMS
  /** Specificity score. */
  let bestScore = -1
  for (const r of routes) {
    /** Effective full path including any ancestor prefix. */
    const effectivePath = resolveBuiltinFullPath(r, byId, fullPaths, visiting)
    /** Match result. */
    const m = builtinMatchRoutePattern(effectivePath, norm)
    if (!m.matched) continue
    /** Concrete routes score above splats. */
    const score = (effectivePath.includes('*') ? 0 : 1000) + effectivePath.length
    if (score > bestScore) {
      bestScore = score
      best = r
      bestParams = m.params
    }
  }
  if (!best) return undefined
  /** Bottom-up ancestor chain. */
  const rev: IBuiltinRouteRecord[] = []
  /** Cycle guard set. */
  const seen = new Set<string>()
  let cursor: IBuiltinRouteRecord | undefined = best
  while (cursor !== undefined && !seen.has(cursor.id)) {
    seen.add(cursor.id)
    rev.push(cursor)
    cursor = cursor.parent ? byId.get(cursor.parent) : undefined
  }
  rev.reverse()
  return { chain: rev, params: bestParams }
}

/** Reads initial standalone browser/hash/memory location safely. */
function readBuiltinInitialLocation(
  mode: 'browser' | 'hash' | 'memory',
  initialPath?: string
): IBuiltinRouterLocation {
  if (mode === 'memory' || typeof window === 'undefined') {
    return parseBuiltinLocation(initialPath ?? '/')
  }
  if (mode === 'hash') {
    /** Hash path stripped of leading `#`. */
    const raw = window.location.hash.replace(/^#/, '') || initialPath || '/'
    return parseBuiltinLocation(raw)
  }
  return {
    pathname: normalizeBuiltinPath(window.location.pathname || '/'),
    search: window.location.search,
    hash: window.location.hash
  }
}

/** Props for `BuiltinChainView`. */
type IBuiltinChainViewProps = {
  readonly chain: readonly IBuiltinRouteRecord[]
  readonly index: number
  readonly baseBridge: IBuiltinRouterBridge
}

/** Returns `null` for leaf built-in routes with no nested child route. */
function renderEmptyOutlet(): ReactNode {
  return null
}

/** Builds a scoped built-in router bridge for nesting depth `index` without nested callbacks. */
function createScopedBuiltinBridge(
  chain: readonly IBuiltinRouteRecord[],
  index: number,
  baseBridge: IBuiltinRouterBridge
): IBuiltinRouterBridge {
  return {
    location: baseBridge.location,
    params: baseBridge.params,
    context: baseBridge.context,
    navigate: baseBridge.navigate,
    registerRoute: baseBridge.registerRoute,
    renderOutlet:
      index + 1 < chain.length
        ? () => createElement(BuiltinChainView, { chain, index: index + 1, baseBridge })
        : renderEmptyOutlet
  }
}

/** Recursively renders one level of a matched nested route chain for `BuiltinAppRouter`. */
function BuiltinChainView({ chain, index, baseBridge }: IBuiltinChainViewProps): ReactNode {
  /** Active route at this nesting depth. */
  const route = chain[index]
  /** Scoped bridge rendering the next child route inside `BuiltinRouterOutlet`. */
  const scopedBridge = useMemo<IBuiltinRouterBridge>(
    () => createScopedBuiltinBridge(chain, index, baseBridge),
    [baseBridge, chain, index]
  )
  return createElement(
    BuiltinRouterContext.Provider,
    { value: scopedBridge },
    createElement(route.component)
  )
}

/** Standalone built-in `AppRouter` used when `@migaia/part-plugin-router` is not installed. */
export function BuiltinAppRouter({
  routes,
  initialPath,
  mode,
  context = EMPTY_ROUTE_CONTEXT,
  notFound: NotFound
}: IBuiltinAppRouterProps): ReactNode {
  /** Resolved history mode. */
  const resolvedMode: 'browser' | 'hash' | 'memory' =
    mode ?? (initialPath !== undefined || typeof window === 'undefined' ? 'memory' : 'browser')
  /** Dynamically registered routes. */
  const [dynamicRoutes, setDynamicRoutes] = useState<readonly IBuiltinRouteRecord[]>([])
  /** Combined base + dynamic route list in O(n). */
  const allRoutes = useMemo(() => {
    if (dynamicRoutes.length === 0) return routes
    /** Insertion-ordered deduplicated map. */
    const map = new Map<string, IBuiltinRouteRecord>()
    for (const r of routes) map.set(r.id, r)
    for (const r of dynamicRoutes) map.set(r.id, r)
    return [...map.values()]
  }, [routes, dynamicRoutes])

  /** Active location snapshot. */
  const [location, setLocation] = useState<IBuiltinRouterLocation>(() =>
    readBuiltinInitialLocation(resolvedMode, initialPath)
  )
  /** Latest location ref for guard checks. */
  const locRef = useRef(location)
  locRef.current = location
  /** Latest routes ref for guard checks. */
  const routesRef = useRef(allRoutes)
  routesRef.current = allRoutes
  /** Latest context ref for guard checks. */
  const ctxRef = useRef(context)
  ctxRef.current = context

  /** Guarded navigation callback. */
  const navigateImpl = useCallback(
    async (to: string, options?: { readonly replace?: boolean }): Promise<boolean> => {
      /** Parsed target location. */
      const nextLoc = parseBuiltinLocation(to)
      /** Matched route chain for target. */
      const targetMatch = matchBuiltinChain(routesRef.current, nextLoc.pathname)
      if (targetMatch) {
        for (const r of targetMatch.chain) {
          if (!r.guard) continue
          /** Guard verdict. */
          const verdict = await r.guard({
            to: nextLoc.pathname,
            from: locRef.current.pathname,
            params: targetMatch.params,
            context: ctxRef.current
          })
          if (verdict === false) return false
          if (typeof verdict === 'string' && verdict.length > 0) {
            setLocation(parseBuiltinLocation(verdict))
            return true
          }
        }
      }
      setLocation(nextLoc)
      if (resolvedMode !== 'memory' && typeof window !== 'undefined') {
        /** Browser history target string. */
        const histTarget = resolvedMode === 'hash' ? `#${to}` : to
        if (options?.replace) window.history.replaceState(null, '', histTarget)
        else window.history.pushState(null, '', histTarget)
      }
      return true
    },
    [resolvedMode]
  )

  /** Registers or replaces one dynamic route. */
  const registerRoute = useCallback((route: IBuiltinRouteRecord) => {
    setDynamicRoutes((prev) => [...prev, route])
  }, [])

  /** Matched route chain for current pathname. */
  const matched = useMemo(
    () => matchBuiltinChain(allRoutes, location.pathname),
    [allRoutes, location.pathname]
  )

  /** Base bridge published via context. */
  const baseBridge = useMemo<IBuiltinRouterBridge>(
    () => ({
      location,
      params: matched?.params ?? EMPTY_ROUTE_PARAMS,
      context,
      navigate: navigateImpl,
      registerRoute,
      renderOutlet: renderEmptyOutlet
    }),
    [location, matched, context, navigateImpl, registerRoute]
  )

  useEffect(() => {
    activeBuiltinBridge = baseBridge
    return () => {
      if (activeBuiltinBridge === baseBridge) activeBuiltinBridge = undefined
    }
  }, [baseBridge])

  if (!matched) {
    return NotFound
      ? createElement(NotFound, { pathname: location.pathname })
      : createElement('div', { 'data-router-not-found': 'true' }, `Not Found: ${location.pathname}`)
  }
  return createElement(BuiltinChainView, { chain: matched.chain, index: 0, baseBridge })
}

/** Reads matched `:param` values from `BuiltinAppRouter`. */
export function useBuiltinRouteParams(): Readonly<Record<string, string>> {
  /** Active built-in router bridge. */
  const bridge = useContext(BuiltinRouterContext)
  return bridge ? bridge.params : EMPTY_ROUTE_PARAMS
}

/** Reads propagated route context from `BuiltinAppRouter`. */
export function useBuiltinRouteContext(): Readonly<Record<string, unknown>> {
  /** Active built-in router bridge. */
  const bridge = useContext(BuiltinRouterContext)
  return bridge ? bridge.context : EMPTY_ROUTE_CONTEXT
}

/** Reads current location snapshot from `BuiltinAppRouter`. */
export function useBuiltinRouterLocation(): IBuiltinRouterLocation {
  /** Active built-in router bridge. */
  const bridge = useContext(BuiltinRouterContext)
  return bridge ? bridge.location : { pathname: '/', search: '', hash: '' }
}

/** Imperatively navigates the active `BuiltinAppRouter`. */
export async function builtinNavigate(
  to: string,
  options?: { readonly replace?: boolean }
): Promise<boolean> {
  if (!activeBuiltinBridge) return false
  return activeBuiltinBridge.navigate(to, options)
}

/** Imperatively registers a dynamic route on the active `BuiltinAppRouter`. */
export function builtinRegisterDynamicRoute(route: IBuiltinRouteRecord): void {
  activeBuiltinBridge?.registerRoute(route)
}

/** Standalone link component for `BuiltinAppRouter`. */
export function BuiltinRouterLink({
  to,
  replace,
  label,
  className,
  children,
  onPress
}: {
  readonly to: string
  readonly replace?: boolean
  readonly label?: string
  readonly className?: string
  readonly children?: ReactNode
  readonly onPress?: () => void
}): ReactNode {
  /** Active built-in router bridge. */
  const bridge = useContext(BuiltinRouterContext)
  return (
    <a
      href={to}
      className={className}
      onClick={(event) => {
        event.preventDefault()
        if (bridge) void bridge.navigate(to, { replace })
        onPress?.()
      }}
    >
      {children ?? label ?? to}
    </a>
  )
}

/** Standalone nested route outlet for `BuiltinAppRouter`. */
export function BuiltinRouterOutlet({ children }: { readonly children?: ReactNode }): ReactNode {
  /** Active built-in router bridge. */
  const bridge = useContext(BuiltinRouterContext)
  if (bridge) {
    /** Rendered child route element. */
    const rendered = bridge.renderOutlet()
    if (rendered !== null && rendered !== undefined) return rendered
  }
  return children ?? null
}
