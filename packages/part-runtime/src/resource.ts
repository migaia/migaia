/**
 * Minimal built-in `ResourceRead` runtime with preserved Error objects and optional request
 * progress. Progress is present ONLY while the active `http` Feature reports it, and is cleared on
 * completion, failure, or abort. Resource writes update the same `progress` snapshot field while
 * running.
 */
import { CoreErrorCode, createCoreError } from './error-code.ts'
import {
  getHttpFeature,
  notifyHttpProgress,
  type IHttpFeature,
  type IHttpProgress,
  type IHttpProgressEvent,
  type IHttpRequestOptions,
  type IHttpResponse
} from './http.ts'
import type { IPageInfo, PaginationController } from './pagination.ts'
import { coreErrorText } from './text.ts'

/** Ambient compile-time shape for bundler `define: { 'process.env.NODE_ENV': '"production"' }`. */
declare const process: { readonly env: { readonly NODE_ENV?: string } }

/** Optional upload/download progress state carried on a resource snapshot while active. */
export type ISnapshotProgress = {
  readonly upload?: IHttpProgress
  readonly download?: IHttpProgress
}

/**
 * Connection state of a stream resource. `attempt` counts consecutive failed connections;
 * `retryInMs` is the wait before the next one while `reconnecting`; `lastEventId` is the server's
 * value, kept as is.
 */
export type IStreamConnection = {
  readonly state: 'connecting' | 'open' | 'reconnecting' | 'closed'
  readonly lastEventId?: string
  readonly retryInMs?: number
  readonly attempt: number
}

/**
 * Snapshot of a resource read, preserving the original Error object, optional progress, and
 * optional page info. `connection` is present only on stream resources.
 */
export type ISnapshot<T> = {
  readonly status: 'loading' | 'ready' | 'error'
  readonly data?: T
  readonly error?: Error
  readonly progress?: ISnapshotProgress
  readonly page?: IPageInfo
  readonly connection?: IStreamConnection
}

/**
 * What a view needs from a resource: a snapshot, change notification and a start hook. Both
 * `ResourceRead` and `ResourceStream` implement it; `subscribe` and `get` work detached.
 */
export type IResourceSource<T> = {
  readonly subscribe: (listener: () => void) => () => void
  readonly get: () => ISnapshot<T>
  ensure(): void
}

/** Execution context injected into resource read and write operations. */
export type IResourceOpContext = {
  readonly http: IHttpFeature
  readonly signal: AbortSignal
  readonly onProgress: (event: IHttpProgressEvent) => void
  readonly page?: IPageInfo
}

/**
 * Optional configuration accepted by `ResourceRead` in addition to or instead of
 * `PaginationController`.
 */
export type IResourceReadOptions = {
  /** Optional pagination controller synchronized with `snapshot.page`. */
  readonly pagination?: PaginationController
  /** Maximum retry attempts after an initial failed read (default `0`). */
  readonly retry?: number
  /** Delay in milliseconds between retry attempts (default `0`). */
  readonly retryDelayMs?: number
}

/** Manages one abortable retry sleep timer without nested callbacks. */
class RetryDelayWaiter {
  /** Promise resolve callback invoked when the timer completes or aborts. */
  readonly #resolve: () => void
  /** Signal cancelling the wait early. */
  readonly #signal: AbortSignal
  /** Active timer handle cleared on abort. */
  #timer: ReturnType<typeof setTimeout> | undefined

  /** Starts the abortable delay timer. */
  constructor(delayMs: number, signal: AbortSignal, resolve: () => void) {
    this.#resolve = resolve
    this.#signal = signal
    this.#signal.addEventListener('abort', this.#onAbort, { once: true })
    this.#timer = setTimeout(this.#onDone, delayMs)
  }

  /** Cancels the timer and resolves immediately when `#signal` aborts. */
  #onAbort = (): void => {
    if (this.#timer !== undefined) {
      clearTimeout(this.#timer)
      this.#timer = undefined
    }
    this.#resolve()
  }

  /** Removes the abort listener and resolves when the delay elapses. */
  #onDone = (): void => {
    this.#timer = undefined
    this.#signal.removeEventListener('abort', this.#onAbort)
    this.#resolve()
  }
}

/** Waits `delayMs` milliseconds unless `signal` aborts first. */
function waitRetryDelay(delayMs: number, signal: AbortSignal): Promise<void> {
  if (delayMs <= 0 || signal.aborted) return Promise.resolve()
  return new Promise<void>((resolve) => {
    new RetryDelayWaiter(delayMs, signal, resolve)
  })
}

/** True when `candidate` is a `PaginationController` rather than `IResourceReadOptions`. */
function isPaginationController(
  candidate: PaginationController | IResourceReadOptions | undefined
): candidate is PaginationController {
  return (
    candidate !== undefined && 'getPage' in candidate && typeof candidate.getPage === 'function'
  )
}

/** Normalizes a caught rejection so `snapshot.error` preserves native Error objects and `cause`. */
function normalizeResourceError(resourceId: string, error: unknown): Error {
  if (error instanceof Error) return error
  return createCoreError(
    CoreErrorCode.RESOURCE_LOAD_FAILED,
    coreErrorText.resourceLoadFailed(resourceId),
    error
  )
}

/** Links an external AbortSignal to an owned AbortController with clean detach support. */
class AbortSignalLink {
  /** External AbortSignal being mirrored. */
  readonly #sourceSignal: AbortSignal
  /** Owned AbortController cancelled when the source signal aborts. */
  readonly #controller: AbortController

  /** Attaches the abort forwarder listener to `sourceSignal`. */
  constructor(sourceSignal: AbortSignal, controller: AbortController) {
    this.#sourceSignal = sourceSignal
    this.#controller = controller
    this.#sourceSignal.addEventListener('abort', this.#onAbort, { once: true })
  }

  /** Forwards source abort reason to the owned controller. */
  #onAbort = (): void => {
    this.#controller.abort(this.#sourceSignal.reason)
  }

  /** Detaches the abort forwarder listener from `sourceSignal`. */
  detach = (): void => {
    this.#sourceSignal.removeEventListener('abort', this.#onAbort)
  }
}

/** Links an external AbortSignal to an owned AbortController and returns a detach callback. */
function linkAbortSignal(
  external: AbortSignal | undefined,
  controller: AbortController
): () => void {
  if (external === undefined) return () => {}
  if (external.aborted) {
    controller.abort(external.reason)
    return () => {}
  }
  return new AbortSignalLink(external, controller).detach
}

/** Extracts an optional `signal` property when a write argument object supplies an AbortSignal. */
function extractSignal(args: unknown): AbortSignal | undefined {
  if (args === null || typeof args !== 'object' || !('signal' in args)) return undefined
  /** Candidate signal field on the operation argument object. */
  const candidate = (args as { readonly signal?: unknown }).signal
  return candidate instanceof AbortSignal ? candidate : undefined
}

/**
 * Per-operation HTTP adapter that wires active `http` progress events into a resource snapshot
 * while isolating throwing caller progress callbacks via `notifyHttpProgress`.
 */
class ScopedProgressHttp implements IHttpFeature {
  /** Underlying active HTTP feature implementation. */
  readonly #base: IHttpFeature
  /** AbortSignal governing the enclosing resource operation. */
  readonly #signal: AbortSignal
  /** Resource snapshot progress sink. */
  readonly #sink: (event: IHttpProgressEvent) => void

  /** Creates a progress-forwarding adapter around `base`. */
  constructor(base: IHttpFeature, signal: AbortSignal, sink: (event: IHttpProgressEvent) => void) {
    this.#base = base
    this.#signal = signal
    this.#sink = sink
  }

  /** Name of the delegated HTTP feature. */
  get name(): string {
    return this.#base.name
  }

  /** Whether the delegated HTTP feature reports progress. */
  get supportsProgress(): boolean {
    return this.#base.supportsProgress
  }

  /** Executes a request through the active HTTP feature and forwards progress safely. */
  request<T = unknown>(url: string, options?: IHttpRequestOptions): Promise<IHttpResponse<T>> {
    /** Caller-supplied progress listener, if any. */
    const userOnProgress = options?.onProgress
    /** AbortController linking caller signal with operation signal when both are present. */
    const mergedController = options?.signal ? new AbortController() : undefined
    /** Cleanup detach handles for merged signals. */
    const detachOp = mergedController ? linkAbortSignal(this.#signal, mergedController) : undefined
    /** Cleanup detach handle for caller-provided signal. */
    const detachUser = mergedController
      ? linkAbortSignal(options?.signal, mergedController)
      : undefined
    /** Effective AbortSignal passed to the transport. */
    const effectiveSignal = mergedController ? mergedController.signal : this.#signal
    /** Composed request options with safe progress forwarding. */
    const nextOptions: IHttpRequestOptions = {
      ...options,
      signal: effectiveSignal,
      onProgress: (event: IHttpProgressEvent) => {
        if (effectiveSignal.aborted) return
        notifyHttpProgress(this.#sink, event)
        notifyHttpProgress(userOnProgress, event)
      }
    }
    return this.#base.request<T>(url, nextOptions).finally(() => {
      detachOp?.()
      detachUser?.()
    })
  }
}

/** Extracts an optional total item count from a loaded paginated resource payload (`IPageSnapshot`). */
function extractPageTotal(data: unknown): number | undefined {
  if (data === null || typeof data !== 'object') return undefined
  /** Candidate record shape carrying `page.total` or top-level `total`. */
  const rec = data as { readonly page?: { readonly total?: unknown }; readonly total?: unknown }
  if (typeof rec.page?.total === 'number') return rec.page.total
  if (typeof rec.total === 'number') return rec.total
  return undefined
}

/**
 * Lists `source` under `id` in the dev-only `window.__partReads` registry, which the editor reads
 * statuses from and tests inspect. Does nothing outside a dev browser build.
 */
export function registerDevSource(id: string, source: IResourceSource<unknown>): void {
  if (
    (import.meta as { readonly env?: { readonly DEV?: boolean } }).env?.DEV &&
    process.env.NODE_ENV !== 'production' &&
    typeof window !== 'undefined'
  ) {
    /** Dev global registry exposing resources for inspection and testing. */
    const host = window as unknown as { __partReads?: Record<string, IResourceSource<unknown>> }
    host.__partReads ??= {}
    host.__partReads[id] = source
  }
}

/**
 * One resource read (an operation declared in `reads`): loads on first use, keeps previous data
 * while refetching, preserves original `Error` objects, tracks active progress, and supports
 * optional `PaginationController` pagination (`setPage`, `setPageSize`, `resetPageOn`).
 */
export class ResourceRead<T> implements IResourceSource<T> {
  /** Current reactive snapshot. */
  #snapshot: ISnapshot<T> = { status: 'loading' }
  /** Whether the initial automatic load has started. */
  #started = false
  /** Monotonic sequence counter for read operations; drops stale responses and progress. */
  #readSeq = 0
  /** Monotonic sequence counter for write operations; drops stale progress updates. */
  #writeSeq = 0
  /** AbortController of the active read operation, if any. */
  #readController: AbortController | undefined
  /** AbortController of the active write operation, if any. */
  #writeController: AbortController | undefined
  /** Active subscribers notified when the snapshot changes. */
  readonly #listeners = new Set<() => void>()
  /** Underlying async loader bound to this resource read. */
  readonly #load: (ctx: IResourceOpContext) => Promise<T>
  /** Optional pagination controller attached to paginated resources. */
  readonly #pagination: PaginationController | undefined
  /** Maximum retry attempts after an initial read failure. */
  readonly #retry: number
  /** Delay in milliseconds between retry attempts. */
  readonly #retryDelayMs: number
  /** Last observed `(index, size)` tuple preventing redundant refetches on `setTotal`. */
  #lastPageKey: string | undefined
  /** Stable identifier `<resource>.<operation>`. */
  readonly id: string

  /** Creates a resource read over `load` with optional `pagination` or `IResourceReadOptions`. */
  constructor(
    id: string,
    load: (ctx: IResourceOpContext) => Promise<T>,
    paginationOrOptions?: PaginationController | IResourceReadOptions
  ) {
    this.id = id
    this.#load = load
    /** Extracted pagination controller, if supplied directly or inside options. */
    const pagination = isPaginationController(paginationOrOptions)
      ? paginationOrOptions
      : paginationOrOptions?.pagination
    this.#pagination = pagination
    this.#retry = isPaginationController(paginationOrOptions)
      ? 0
      : Math.max(0, Math.floor(paginationOrOptions?.retry ?? 0))
    this.#retryDelayMs = isPaginationController(paginationOrOptions)
      ? 0
      : Math.max(0, Math.floor(paginationOrOptions?.retryDelayMs ?? 0))
    if (pagination !== undefined) {
      const initialPage = pagination.getPage()
      this.#lastPageKey = `${initialPage.index}:${initialPage.size}`
      this.#snapshot = { status: 'loading', page: initialPage }
      pagination.subscribe(this.#onPaginationChange)
    }
    registerDevSource(id, this as IResourceSource<unknown>)
  }

  /** Returns the current resource snapshot. */
  get = (): ISnapshot<T> => this.#snapshot

  /** Updates the 1-based page index on a paginated resource read. */
  setPage(index: number): void {
    this.#pagination?.setPage(index)
  }

  /** Updates the page size (resetting page index to `1`) on a paginated resource read. */
  setPageSize(size: number): void {
    this.#pagination?.setPageSize(size)
  }

  /** Returns the active pagination state when `paginate` is configured. */
  getPage(): IPageInfo | undefined {
    return this.#pagination?.getPage()
  }

  /**
   * Reacts to pagination changes: mirrors `page` into `#snapshot` and refetches when index/size
   * changed.
   */
  #onPaginationChange = (): void => {
    if (this.#pagination === undefined) return
    /** Current pagination descriptor after change. */
    const nextPage = this.#pagination.getPage()
    /** Key identifying `(index, size)` to distinguish page navigation from `total` sync. */
    const nextKey = `${nextPage.index}:${nextPage.size}`
    this.#set({ ...this.#snapshot, page: nextPage })
    if (nextKey !== this.#lastPageKey) {
      this.#lastPageKey = nextKey
      if (this.#started) void this.refetch()
    }
  }

  /** Starts the initial load once when the first subscriber mounts. */
  ensure(): void {
    if (this.#started) return
    this.#started = true
    void this.refetch()
  }

  /** Aborts any in-flight read or write operation and clears snapshot progress immediately. */
  abort(): void {
    this.#readSeq += 1
    this.#writeSeq += 1
    this.#readController?.abort()
    this.#readController = undefined
    this.#writeController?.abort()
    this.#writeController = undefined
    this.#clearProgress()
  }

  /** Loads again, keeping previous data visible until the new result arrives. */
  async refetch(): Promise<void> {
    this.#readController?.abort()
    /** Fresh AbortController for this read attempt. */
    const controller = new AbortController()
    this.#readController = controller
    /** Sequence token identifying this read attempt. */
    const seq = ++this.#readSeq
    if (this.#snapshot.data === undefined && this.#snapshot.status !== 'loading') {
      this.#set({ status: 'loading' })
    }
    /** Per-read operation context with progress reporting wired to this snapshot. */
    const ctx = this.#createOpContext(controller.signal, (event) => {
      if (seq !== this.#readSeq || controller.signal.aborted) return
      this.#mergeProgress(event)
    })
    try {
      /** Attempt loop honoring `#retry` while stopping immediately on abort or superseding read. */
      for (let attempt = 0; attempt <= this.#retry; attempt += 1) {
        try {
          /** Loaded payload from the resource read operation. */
          const data = await this.#load(ctx)
          if (seq === this.#readSeq && !controller.signal.aborted) {
            if (this.#pagination !== undefined) {
              const total = extractPageTotal(data)
              if (total !== undefined) this.#pagination.setTotal(total)
              this.#set({ status: 'ready', data, page: this.#pagination.getPage() })
            } else {
              this.#set({ status: 'ready', data })
            }
          }
          return
        } catch (error) {
          if (controller.signal.aborted || seq !== this.#readSeq) return
          if (attempt < this.#retry) {
            await waitRetryDelay(this.#retryDelayMs, controller.signal)
            if (controller.signal.aborted || seq !== this.#readSeq) return
            continue
          }
          this.#set({
            status: 'error',
            ...(this.#snapshot.data === undefined ? {} : { data: this.#snapshot.data }),
            ...(this.#pagination === undefined ? {} : { page: this.#pagination.getPage() }),
            error: normalizeResourceError(this.id, error)
          })
          return
        }
      }
    } finally {
      if (this.#readController === controller) this.#readController = undefined
      if (seq === this.#readSeq) this.#clearProgress()
    }
  }

  /**
   * Executes a mutating resource write operation while mirroring any reported upload/download
   * progress onto this read's snapshot. Clears `progress` on completion, failure, or abort.
   */
  async runWrite<R>(
    work: (ctx: IResourceOpContext) => Promise<R>,
    externalSignal?: AbortSignal
  ): Promise<R> {
    /** Owned AbortController for this write execution. */
    const controller = new AbortController()
    /** Detach callback for any caller-supplied AbortSignal. */
    const detach = linkAbortSignal(externalSignal, controller)
    this.#writeController = controller
    /** Sequence token identifying this write execution. */
    const seq = ++this.#writeSeq
    /** Per-write operation context wired to this snapshot's progress field. */
    const ctx = this.#createOpContext(controller.signal, (event) => {
      if (seq !== this.#writeSeq || controller.signal.aborted) return
      this.#mergeProgress(event)
    })
    try {
      return await work(ctx)
    } finally {
      detach()
      if (this.#writeController === controller) this.#writeController = undefined
      if (seq === this.#writeSeq) this.#clearProgress()
    }
  }

  /** Applies an external progress update (used when a write mirrors progress across multiple reads). */
  applyExternalProgress(event: IHttpProgressEvent): void {
    this.#mergeProgress(event)
  }

  /** Clears progress (used when a multi-read write completes, fails, or aborts). */
  clearExternalProgress(): void {
    this.#clearProgress()
  }

  /** Subscribes a listener to snapshot changes; returns an unsubscribe callback. */
  subscribe = (listener: () => void): (() => void) => {
    this.#listeners.add(listener)
    return () => {
      this.#listeners.delete(listener)
    }
  }

  /** Creates an `IResourceOpContext` wrapping the active `http` Feature. */
  #createOpContext(
    signal: AbortSignal,
    sink: (event: IHttpProgressEvent) => void
  ): IResourceOpContext {
    /** Progress-reporting HTTP adapter around the currently registered HTTP feature. */
    const http = new ScopedProgressHttp(getHttpFeature(), signal, sink)
    return {
      http,
      signal,
      ...(this.#pagination === undefined ? {} : { page: this.#pagination.getPage() }),
      onProgress: (event: IHttpProgressEvent) => {
        if (signal.aborted) return
        notifyHttpProgress(sink, event)
      }
    }
  }

  /** Merges upload/download progress into the current snapshot and notifies subscribers. */
  #mergeProgress(event: IHttpProgressEvent): void {
    if (event.upload === undefined && event.download === undefined) return
    /** Merged progress snapshot retaining prior direction when only one direction updates. */
    const nextProgress: ISnapshotProgress = {
      ...(this.#snapshot.progress?.upload === undefined
        ? {}
        : { upload: this.#snapshot.progress.upload }),
      ...(this.#snapshot.progress?.download === undefined
        ? {}
        : { download: this.#snapshot.progress.download }),
      ...(event.upload === undefined ? {} : { upload: event.upload }),
      ...(event.download === undefined ? {} : { download: event.download })
    }
    this.#set({ ...this.#snapshot, progress: nextProgress })
  }

  /** Removes the optional `progress` field from the current snapshot if present. */
  #clearProgress(): void {
    if (this.#snapshot.progress === undefined) return
    const { progress: _dropped, ...rest } = this.#snapshot
    this.#set(rest)
  }

  /** Replaces the snapshot and notifies all active subscribers. */
  #set(next: ISnapshot<T>): void {
    this.#snapshot = next
    for (const listener of this.#listeners) listener()
  }
}

/**
 * Creates a standalone `IResourceOpContext` backed by the active `http` Feature (for write-only
 * resources).
 */
export function createOpContext(signal?: AbortSignal): IResourceOpContext {
  /** Effective AbortSignal for standalone command operations. */
  const effectiveSignal = signal ?? new AbortController().signal
  return {
    http: getHttpFeature(),
    signal: effectiveSignal,
    onProgress: () => {}
  }
}

/** Invokes a resource read function passing the runtime operation context. */
export function callReadOp<T>(
  fn: (...args: never[]) => Promise<T>,
  ctx: IResourceOpContext
): Promise<T> {
  return (fn as unknown as (opCtx: IResourceOpContext) => Promise<T>)(ctx)
}

/** Invokes a resource write function passing caller arguments and the runtime operation context. */
export function callWriteOp<A, R>(
  fn: (...args: never[]) => Promise<R>,
  args: A,
  ctx: IResourceOpContext
): Promise<R> {
  return (fn as unknown as (input: A, opCtx: IResourceOpContext) => Promise<R>)(args, ctx)
}

/** Tag -> set of `ResourceRead` instances tagged for cross-resource invalidation. */
const resourceTagIndex = new Map<string, Set<ResourceRead<unknown>>>()

/** Listener notified whenever `invalidateResourceTags` runs (for query-engine plugins). */
export type ITagInvalidator = (tags: readonly string[]) => void

/** Registered external tag-invalidation listeners (TanStack/ahooks/mini query caches). */
const tagInvalidators = new Set<ITagInvalidator>()

/** Registers an external cache listener invoked by `invalidateResourceTags`; returns unsubscribe. */
export function registerTagInvalidator(listener: ITagInvalidator): () => void {
  tagInvalidators.add(listener)
  return () => {
    tagInvalidators.delete(listener)
  }
}

/** Registers a `ResourceRead` under one or more cache tags for cross-resource invalidation. */
export function registerResourceTags(read: ResourceRead<unknown>, tags: readonly string[]): void {
  for (const tag of tags) {
    /** Bucket of reads registered under `tag`. */
    let bucket = resourceTagIndex.get(tag)
    if (bucket === undefined) {
      bucket = new Set()
      resourceTagIndex.set(tag, bucket)
    }
    bucket.add(read)
  }
}

/** Unregisters a `ResourceRead` from the specified cache tags. */
export function unregisterResourceTags(read: ResourceRead<unknown>, tags: readonly string[]): void {
  for (const tag of tags) {
    /** Bucket of reads registered under `tag`. */
    const bucket = resourceTagIndex.get(tag)
    if (bucket === undefined) continue
    bucket.delete(read)
    if (bucket.size === 0) resourceTagIndex.delete(tag)
  }
}

/**
 * Refetches every registered `ResourceRead` sharing at least one tag in `tags` (O(matches),
 * deduplicated so a read with multiple matching tags refetches once) and broadcasts to registered
 * plugin tag invalidators.
 */
export function invalidateResourceTags(tags: readonly string[]): void {
  /** Deduplicated set of reads to refetch across all matching tags. */
  const targets = new Set<ResourceRead<unknown>>()
  for (const tag of tags) {
    /** Bucket of reads registered under `tag`. */
    const bucket = resourceTagIndex.get(tag)
    if (bucket === undefined) continue
    for (const read of bucket) targets.add(read)
  }
  for (const read of targets) void read.refetch()
  for (const listener of tagInvalidators) {
    try {
      listener(tags)
    } catch {
      /* isolate plugin invalidator errors from caller */
    }
  }
}

/**
 * Runs a resource write operation, updating `progress` on every owning `ResourceRead` while active
 * and clearing `progress` on completion, failure, or abort.
 */
export async function runResourceWrite<A, R>(
  reads: readonly ResourceRead<unknown>[],
  fn: (...args: never[]) => Promise<R>,
  args: A
): Promise<R> {
  /** Optional AbortSignal extracted from `args.signal`. */
  const externalSignal = extractSignal(args)
  if (reads.length === 0) {
    return callWriteOp(fn, args, createOpContext(externalSignal))
  }
  if (reads.length === 1) {
    return reads[0].runWrite((ctx) => callWriteOp(fn, args, ctx), externalSignal)
  }
  /** Shared AbortController for multi-read write execution. */
  const controller = new AbortController()
  /** Detach handle for any caller-provided AbortSignal. */
  const detach = linkAbortSignal(externalSignal, controller)
  /** Progress-forwarding HTTP feature fanning updates out to all owning reads. */
  const http = new ScopedProgressHttp(getHttpFeature(), controller.signal, (event) => {
    if (controller.signal.aborted) return
    for (const read of reads) read.applyExternalProgress(event)
  })
  /** Shared operation context passed to the write operation. */
  const ctx: IResourceOpContext = {
    http,
    signal: controller.signal,
    onProgress: (event) => {
      if (controller.signal.aborted) return
      for (const read of reads) read.applyExternalProgress(event)
    }
  }
  try {
    return await callWriteOp(fn, args, ctx)
  } finally {
    detach()
    for (const read of reads) read.clearExternalProgress()
  }
}
