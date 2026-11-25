/**
 * Dev-only Partom Devtools runtime controller (`plugins/devtools/runtime.ts`, `parts R6`). Stores
 * bounded O(1) ring-buffered event-chain traces, per-node binding metadata, and live store state
 * inspectors, exposing `devtoolsController` and `window.__partomDevtools`.
 */

/** Input payload passed to `DevtoolsController.recordChainEvent`. */
export type IDevtoolsChainEventInput = {
  readonly nodeId: string
  readonly event: string
  readonly steps: readonly string[] | number
  readonly durationMs: number
  readonly ok: boolean
  readonly page?: string
  readonly error?: string
  readonly timestamp?: number
}

/** Recorded event-chain execution entry stored in the bounded ring buffer. */
export type IDevtoolsChainEvent = {
  readonly id: string
  readonly nodeId: string
  readonly event: string
  readonly steps: readonly string[]
  readonly stepCount: number
  readonly durationMs: number
  readonly ok: boolean
  readonly page?: string
  readonly error?: string
  readonly timestamp: number
}

/** Descriptor for one prop binding on a rendered node. */
export type IDevtoolsBindingDescriptor = {
  readonly prop: string
  readonly kind: 'store' | 'derive' | 'resource' | 'context' | 'hook' | 'other'
  readonly target: string
}

/** Flexible input accepted by `DevtoolsController.registerNodeBindings`. */
export type IDevtoolsNodeBindingsInput =
  | readonly IDevtoolsBindingDescriptor[]
  | {
      readonly part?: string
      readonly page?: string
      readonly project?: string
      readonly sourcePath?: string
      readonly stores?: readonly string[]
      readonly derives?: readonly string[]
      readonly bindings?: readonly IDevtoolsBindingDescriptor[] | Readonly<Record<string, unknown>>
    }
  | Readonly<Record<string, unknown>>

/** Normalized node-binding record exposed to the Devtools Bindings tab. */
export type IDevtoolsNodeBindingRecord = {
  readonly nodeId: string
  readonly part: string
  readonly page: string
  readonly project?: string
  readonly sourcePath?: string
  readonly stores: readonly string[]
  readonly derives: readonly string[]
  readonly bindings: readonly IDevtoolsBindingDescriptor[]
  readonly updatedAt: number
}

/** Evaluated snapshot of one registered store inspector. */
export type IDevtoolsStoreSnapshot = {
  readonly id: string
  readonly state: unknown
  readonly error?: string
}

/** Immutable reactive snapshot returned by `DevtoolsController.get()`. */
export type IDevtoolsSnapshot = {
  readonly chains: readonly IDevtoolsChainEvent[]
  readonly nodes: readonly IDevtoolsNodeBindingRecord[]
  readonly stores: readonly IDevtoolsStoreSnapshot[]
  readonly version: number
}

/** Configuration options for `DevtoolsController`. */
export type IDevtoolsControllerOptions = {
  /** Maximum event-chain entries retained in the O(1) ring buffer (default `200`). */
  readonly maxChainEvents?: number
  /** Maximum registered node binding entries retained (default `500`). */
  readonly maxNodes?: number
  /** Clock provider returning epoch ms (default `Date.now`). */
  readonly now?: () => number
}

/** Default ring buffer capacity for recorded event-chain executions. */
const DEFAULT_MAX_CHAIN_EVENTS = 200
/** Default maximum node binding records kept in memory. */
const DEFAULT_MAX_NODES = 500

/** Creates a listener unsubscribe closure without nesting inside class field arrows. */
function createUnsubscribe(listeners: Set<() => void>, listener: () => void): () => void {
  return () => {
    listeners.delete(listener)
  }
}

/** Creates an unregister callback for one node binding without nesting closures. */
function createNodeUnregister(controller: DevtoolsController, nodeId: string): () => void {
  return () => {
    controller.unregisterNodeBindings(nodeId)
  }
}

/** Creates an unregister callback for one store inspector without nesting closures. */
function createStoreUnregister(controller: DevtoolsController, id: string): () => void {
  return () => {
    controller.unregisterStoreInspector(id)
  }
}

/** Converts a plain `{ prop: binding }` map into normalized `IDevtoolsBindingDescriptor[]`. */
function descriptorsFromMap(
  map: Readonly<Record<string, unknown>>
): readonly IDevtoolsBindingDescriptor[] {
  /** Collected binding descriptors. */
  const out: IDevtoolsBindingDescriptor[] = []
  for (const [prop, raw] of Object.entries(map)) {
    if (typeof raw === 'object' && raw !== null) {
      /** Record view inspecting store/derive/resource/context/hook keys. */
      const rec = raw as Readonly<Record<string, unknown>>
      if (typeof rec.store === 'string') {
        const suffix = typeof rec.select === 'string' ? `.${rec.select}` : ''
        out.push({ prop, kind: 'store', target: `${rec.store}${suffix}` })
        continue
      }
      if (typeof rec.derive === 'string') {
        const suffix = typeof rec.select === 'string' ? `.${rec.select}` : ''
        out.push({ prop, kind: 'derive', target: `${rec.derive}${suffix}` })
        continue
      }
      if (typeof rec.resource === 'string') {
        out.push({ prop, kind: 'resource', target: rec.resource })
        continue
      }
      if (typeof rec.context === 'string') {
        out.push({ prop, kind: 'context', target: `${rec.context}.${String(rec.field ?? '')}` })
        continue
      }
      if (typeof rec.hook === 'string') {
        out.push({ prop, kind: 'hook', target: `${rec.hook}.${String(rec.field ?? '')}` })
        continue
      }
    }
    out.push({ prop, kind: 'other', target: typeof raw === 'string' ? raw : prop })
  }
  return out
}

/** Normalizes any `registerNodeBindings` input into a uniform `IDevtoolsNodeBindingRecord`. */
function normalizeNodeRecord(
  nodeId: string,
  input: IDevtoolsNodeBindingsInput,
  nowMs: number
): IDevtoolsNodeBindingRecord {
  /** Descriptor list extracted from array, structured record, or raw binding map. */
  let descriptors: readonly IDevtoolsBindingDescriptor[]
  /** Optional part id metadata. */
  let part = 'unknown'
  /** Optional page id metadata. */
  let page = 'index'
  /** Optional `<org>/<name>` project id. */
  let project: string | undefined
  /** Optional metadata source file path. */
  let sourcePath: string | undefined
  /** Explicit store list, if provided. */
  let explicitStores: readonly string[] = []
  /** Explicit derive list, if provided. */
  let explicitDerives: readonly string[] = []

  if (Array.isArray(input)) {
    descriptors = input
  } else {
    /** Record view inspecting structured metadata keys. */
    const rec = input as Readonly<Record<string, unknown>>
    const isStructured =
      'bindings' in rec ||
      'part' in rec ||
      'page' in rec ||
      'sourcePath' in rec ||
      'stores' in rec ||
      'derives' in rec
    if (isStructured) {
      if (typeof rec.part === 'string' && rec.part.length > 0) part = rec.part
      if (typeof rec.page === 'string' && rec.page.length > 0) page = rec.page
      if (typeof rec.project === 'string' && rec.project.length > 0) project = rec.project
      if (typeof rec.sourcePath === 'string' && rec.sourcePath.length > 0)
        sourcePath = rec.sourcePath
      if (Array.isArray(rec.stores))
        explicitStores = rec.stores.filter((s): s is string => typeof s === 'string')
      if (Array.isArray(rec.derives))
        explicitDerives = rec.derives.filter((d): d is string => typeof d === 'string')
      if (Array.isArray(rec.bindings)) {
        descriptors = rec.bindings as readonly IDevtoolsBindingDescriptor[]
      } else if (typeof rec.bindings === 'object' && rec.bindings !== null) {
        descriptors = descriptorsFromMap(rec.bindings as Readonly<Record<string, unknown>>)
      } else {
        descriptors = []
      }
    } else {
      descriptors = descriptorsFromMap(rec)
    }
  }

  /** Deduplicated store references bound by this node. */
  const storeSet = new Set<string>(explicitStores)
  /** Deduplicated derive references bound by this node. */
  const deriveSet = new Set<string>(explicitDerives)
  for (const desc of descriptors) {
    if (desc.kind === 'store') storeSet.add(desc.target)
    else if (desc.kind === 'derive') deriveSet.add(desc.target)
  }
  return {
    nodeId,
    part,
    page,
    ...(project === undefined ? {} : { project }),
    ...(sourcePath === undefined ? {} : { sourcePath }),
    stores: [...storeSet],
    derives: [...deriveSet],
    bindings: descriptors,
    updatedAt: nowMs
  }
}

/**
 * Bounded O(1) ring-buffered Devtools telemetry controller. Tracks event-chain runs, node bindings,
 * and live store inspectors for dev-only inspection.
 */
export class DevtoolsController {
  /** Maximum ring buffer capacity for event-chain entries. */
  readonly #chainCap: number
  /** Maximum retained node binding entries. */
  readonly #maxNodes: number
  /** Clock provider returning epoch milliseconds. */
  readonly #now: () => number
  /** Fixed-size circular buffer storing recent event-chain executions. */
  #chainRing: (IDevtoolsChainEvent | undefined)[]
  /** Index of the oldest entry in `#chainRing`. */
  #chainHead = 0
  /** Current number of valid entries in `#chainRing`. */
  #chainSize = 0
  /** Monotonic sequence counter for chain event identifiers. */
  #chainSeq = 0
  /** Registered node binding metadata keyed by `nodeId` in insertion order. */
  readonly #nodeBindings = new Map<string, IDevtoolsNodeBindingRecord>()
  /** Registered store state getters keyed by store `id`. */
  readonly #storeInspectors = new Map<string, () => unknown>()
  /** Subscribers notified whenever the snapshot changes. */
  readonly #listeners = new Set<() => void>()
  /** Monotonic snapshot version counter. */
  #version = 0
  /** Latest immutable snapshot returned by `get()`. */
  #snapshot: IDevtoolsSnapshot = { chains: [], nodes: [], stores: [], version: 0 }

  /** Constructs a `DevtoolsController` with bounded ring buffer capacities. */
  constructor(options?: IDevtoolsControllerOptions) {
    this.#chainCap = Math.max(1, options?.maxChainEvents ?? DEFAULT_MAX_CHAIN_EVENTS)
    this.#maxNodes = Math.max(1, options?.maxNodes ?? DEFAULT_MAX_NODES)
    this.#now = options?.now ?? Date.now
    this.#chainRing = Array.from<IDevtoolsChainEvent | undefined>({ length: this.#chainCap })
  }

  /** Records one event-chain execution in O(1) time inside the bounded ring buffer. */
  recordChainEvent(input: IDevtoolsChainEventInput): IDevtoolsChainEvent {
    this.#chainSeq += 1
    /** Effective step count preserving numeric counts when step labels are omitted. */
    const stepCount = typeof input.steps === 'number' ? input.steps : input.steps.length
    /** Normalized step label array. */
    const steps = typeof input.steps === 'number' ? [] : [...input.steps]
    /** Recorded immutable event-chain entry. */
    const entry: IDevtoolsChainEvent = {
      id: `chain-${this.#chainSeq}`,
      nodeId: input.nodeId,
      event: input.event,
      steps,
      stepCount,
      durationMs: input.durationMs,
      ok: input.ok,
      ...(input.page === undefined ? {} : { page: input.page }),
      ...(input.error === undefined ? {} : { error: input.error }),
      timestamp: input.timestamp ?? this.#now()
    }
    /** Ring slot receiving the new entry in O(1). */
    const writeIdx = (this.#chainHead + this.#chainSize) % this.#chainCap
    this.#chainRing[writeIdx] = entry
    if (this.#chainSize < this.#chainCap) {
      this.#chainSize += 1
    } else {
      this.#chainHead = (this.#chainHead + 1) % this.#chainCap
    }
    this.#commit()
    return entry
  }

  /** Registers or updates binding metadata for `nodeId`; returns an unregister callback. */
  registerNodeBindings(nodeId: string, bindings: IDevtoolsNodeBindingsInput): () => void {
    if (!this.#nodeBindings.has(nodeId) && this.#nodeBindings.size >= this.#maxNodes) {
      /** Oldest node id evicted in O(1) to keep memory bounded. */
      const oldest = this.#nodeBindings.keys().next()
      if (!oldest.done) this.#nodeBindings.delete(oldest.value)
    }
    this.#nodeBindings.set(nodeId, normalizeNodeRecord(nodeId, bindings, this.#now()))
    this.#commit()
    return createNodeUnregister(this, nodeId)
  }

  /** Removes a previously registered node binding record by `nodeId`. */
  unregisterNodeBindings(nodeId: string): void {
    if (!this.#nodeBindings.delete(nodeId)) return
    this.#commit()
  }

  /** Registers a live store state inspector getter; returns an unregister callback. */
  registerStoreInspector(id: string, getState: () => unknown): () => void {
    this.#storeInspectors.set(id, getState)
    this.#commit()
    return createStoreUnregister(this, id)
  }

  /** Removes a registered store inspector by `id`. */
  unregisterStoreInspector(id: string): void {
    if (!this.#storeInspectors.delete(id)) return
    this.#commit()
  }

  /** Clears all recorded event-chain traces from the ring buffer. */
  clearChains = (): void => {
    if (this.#chainSize === 0) return
    this.#chainRing = Array.from<IDevtoolsChainEvent | undefined>({ length: this.#chainCap })
    this.#chainHead = 0
    this.#chainSize = 0
    this.#commit()
  }

  /** Re-samples all registered store inspectors and publishes an updated snapshot. */
  refreshStores = (): void => {
    this.#commit()
  }

  /** Evaluates every registered store inspector safely and returns current snapshots. */
  sampleStores = (): readonly IDevtoolsStoreSnapshot[] => {
    /** Collected store state snapshots in registration order. */
    const out: IDevtoolsStoreSnapshot[] = []
    for (const [id, getState] of this.#storeInspectors) {
      try {
        out.push({ id, state: getState() })
      } catch (error) {
        out.push({
          id,
          state: undefined,
          error: error instanceof Error ? error.message : String(error)
        })
      }
    }
    return out
  }

  /** Returns the latest immutable Devtools snapshot for `useSyncExternalStore`. */
  get = (): IDevtoolsSnapshot => this.#snapshot

  /** Subscribes a listener to snapshot changes; returns an unsubscribe function. */
  subscribe = (listener: () => void): (() => void) => {
    this.#listeners.add(listener)
    return createUnsubscribe(this.#listeners, listener)
  }

  /** Reads ring buffer entries from newest to oldest in O(k) without sorting. */
  #readChainsNewestFirst(): readonly IDevtoolsChainEvent[] {
    /** Ordered chain entries (newest first). */
    const out: IDevtoolsChainEvent[] = []
    for (let i = this.#chainSize - 1; i >= 0; i -= 1) {
      /** Circular index inside `#chainRing`. */
      const idx = (this.#chainHead + i) % this.#chainCap
      const item = this.#chainRing[idx]
      if (item !== undefined) out.push(item)
    }
    return out
  }

  /** Commits a fresh immutable snapshot and notifies all subscribed listeners. */
  #commit(): void {
    this.#version += 1
    this.#snapshot = {
      chains: this.#readChainsNewestFirst(),
      nodes: [...this.#nodeBindings.values()],
      stores: this.sampleStores(),
      version: this.#version
    }
    for (const listener of this.#listeners) listener()
  }
}

/**
 * Shared singleton Devtools controller attached to `window.__partomDevtools` in browser
 * environments.
 */
export const devtoolsController = new DevtoolsController()

/** Attaches `controller` to `window.__partomDevtools` when running in a browser environment. */
function attachGlobalDevtools(controller: DevtoolsController): void {
  if (typeof window === 'undefined') return
  /** Window host augmented with the Partom Devtools controller reference. */
  const host = window as unknown as { __partomDevtools?: DevtoolsController }
  host.__partomDevtools = controller
}

attachGlobalDevtools(devtoolsController)
