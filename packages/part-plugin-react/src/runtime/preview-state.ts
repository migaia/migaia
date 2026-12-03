/**
 * Dev-only live preview state bridge (`@migaia/part-plugin-react/runtime`): listens for editor
 * `postMessage` notifications (`part-preview:set-state` / `part-preview:clear-states`) and notifies
 * only the affected node component in O(1) so hover, focus, disabled, loading, and empty states
 * preview live without reloading the preview iframe. Never imported in production codegen.
 */
import { useSyncExternalStore } from 'react'

/** `postMessage` type setting or clearing the active preview state of one node. */
export const PREVIEW_STATE_MESSAGE_TYPE = 'part-preview:set-state'

/** `postMessage` type clearing all active preview states in the preview frame. */
export const PREVIEW_STATE_CLEAR_MESSAGE_TYPE = 'part-preview:clear-states'

/** Supported previewable interactive and visual state names. */
export type IPreviewStateName = 'hover' | 'focus' | 'disabled' | 'loading' | 'empty'

/** Declared part prop capabilities consulted when synthesizing live preview props. */
export type IPreviewStateCapabilities = {
  readonly disabled?: boolean
  readonly loading?: boolean
  readonly empty?: boolean
  readonly rows?: boolean
  readonly items?: boolean
  readonly data?: boolean
}

/** Allowed preview state values accepted over `window.postMessage`. */
const ALLOWED_PREVIEW_STATES: ReadonlySet<string> = new Set([
  'hover',
  'focus',
  'disabled',
  'loading',
  'empty'
])

/** Normalizes an untrusted state string into a valid `IPreviewStateName` or `undefined`. */
function parsePreviewStateName(raw: unknown): IPreviewStateName | undefined {
  if (typeof raw !== 'string') return undefined
  return ALLOWED_PREVIEW_STATES.has(raw) ? (raw as IPreviewStateName) : undefined
}

/** Creates an unsubscribe function removing `listener` from `nodeId`'s listener set. */
function createNodeUnsubscribe(
  listenersByNode: Map<string, Set<() => void>>,
  nodeId: string,
  listener: () => void
): () => void {
  return () => {
    const bucket = listenersByNode.get(nodeId)
    if (bucket === undefined) return
    bucket.delete(listener)
    if (bucket.size === 0) listenersByNode.delete(nodeId)
  }
}

/**
 * Per-window registry mapping `nodeId -> active preview state` with per-node subscriber buckets for
 * O(1) targeted React re-renders.
 */
class PreviewStateRegistry {
  /** Active preview state per node id. */
  readonly #states = new Map<string, IPreviewStateName>()
  /** Subscriber sets keyed by `nodeId` so toggling one node never re-renders siblings. */
  readonly #listeners = new Map<string, Set<() => void>>()
  /** True once the global `window` message listener has been attached. */
  #attached = false

  /** Handles incoming `part-preview:set-state` and `part-preview:clear-states` window messages. */
  readonly #handleMessage = (event: MessageEvent): void => {
    const data = event.data
    if (data === null || typeof data !== 'object') return
    const rec = data as Readonly<Record<string, unknown>>
    if (rec.type === PREVIEW_STATE_CLEAR_MESSAGE_TYPE) {
      this.clear()
      return
    }
    if (rec.type !== PREVIEW_STATE_MESSAGE_TYPE) return
    if (typeof rec.nodeId !== 'string' || rec.nodeId.length === 0) return
    const nextState =
      rec.state === null || rec.state === undefined || rec.state === ''
        ? undefined
        : parsePreviewStateName(rec.state)
    this.set(rec.nodeId, nextState)
  }

  /** Lazily attaches the `window` message listener in browser environments. */
  #ensureAttached(): void {
    if (this.#attached || typeof window === 'undefined') return
    this.#attached = true
    window.addEventListener('message', this.#handleMessage)
  }

  /** Notifies all subscribers listening to `nodeId`. */
  #notifyNode(nodeId: string): void {
    const bucket = this.#listeners.get(nodeId)
    if (bucket === undefined) return
    for (const listener of bucket) listener()
  }

  /** Reads the active preview state for `nodeId`, or `undefined` when inactive. */
  get(nodeId: string): IPreviewStateName | undefined {
    return this.#states.get(nodeId)
  }

  /** Updates or clears the active preview state for `nodeId` and notifies its listeners. */
  set(nodeId: string, state: IPreviewStateName | null | undefined): void {
    const normalized = state === null ? undefined : state
    const prev = this.#states.get(nodeId)
    if (prev === normalized) return
    if (normalized === undefined) this.#states.delete(nodeId)
    else this.#states.set(nodeId, normalized)
    this.#notifyNode(nodeId)
  }

  /** Clears all active preview states and notifies only previously active nodes. */
  clear(): void {
    if (this.#states.size === 0) return
    const affected = [...this.#states.keys()]
    this.#states.clear()
    for (const nodeId of affected) this.#notifyNode(nodeId)
  }

  /** Subscribes `listener` to preview state transitions for `nodeId`. */
  subscribe(nodeId: string, listener: () => void): () => void {
    this.#ensureAttached()
    let bucket = this.#listeners.get(nodeId)
    if (bucket === undefined) {
      bucket = new Set<() => void>()
      this.#listeners.set(nodeId, bucket)
    }
    bucket.add(listener)
    return createNodeUnsubscribe(this.#listeners, nodeId, listener)
  }
}

/** Singleton dev preview state registry for the current preview window. */
const previewStateRegistry = new PreviewStateRegistry()

/** Programmatically sets or clears the active preview state of `nodeId` (dev / test helper). */
export function setPreviewNodeState(
  nodeId: string,
  state: IPreviewStateName | null | undefined
): void {
  previewStateRegistry.set(nodeId, state)
}

/** Programmatically clears all active preview states (dev / test helper). */
export function clearPreviewNodeStates(): void {
  previewStateRegistry.clear()
}

/** Subscribes a generated dev node component to its live editor preview state in O(1). */
export function usePreviewState(nodeId: string): IPreviewStateName | undefined {
  return useSyncExternalStore(
    (onStoreChange) => previewStateRegistry.subscribe(nodeId, onStoreChange),
    () => previewStateRegistry.get(nodeId),
    () => undefined
  )
}

/**
 * Merges dev preview state DOM attributes (`data-preview-state`, `aria-disabled`, `data-state`,
 * `aria-busy`) into `base`. Returns `base` unchanged when `previewState` is inactive to preserve
 * referential equality.
 */
export function mergePreviewStateAttrs(
  base: Readonly<Record<string, unknown>> | undefined,
  previewState: IPreviewStateName | undefined
): Readonly<Record<string, unknown>> | undefined {
  if (previewState === undefined) return base
  /** Merged attribute record carrying `data-preview-state` and semantic state attributes. */
  const next: Record<string, unknown> = {
    ...base,
    'data-preview-state': previewState
  }
  if (previewState === 'disabled' && next['aria-disabled'] === undefined) {
    next['aria-disabled'] = true
  } else if (previewState === 'loading') {
    next['data-state'] = 'loading'
    next['aria-busy'] = true
  } else if (previewState === 'empty') {
    next['data-state'] = 'empty'
  }
  return next
}

/**
 * Appends any state-specific `className` declared for `previewState` onto `base`. Returns `base`
 * unchanged when inactive or when no extra class string is declared.
 */
export function mergePreviewStateClassName(
  base: string | undefined,
  previewState: IPreviewStateName | undefined,
  stateClasses?: Partial<Readonly<Record<IPreviewStateName, string>>>
): string | undefined {
  if (previewState === undefined || stateClasses === undefined) return base
  /** Extra utility classes configured for the active preview state. */
  const extra = stateClasses[previewState]
  if (typeof extra !== 'string' || extra.trim().length === 0) return base
  return base !== undefined && base.length > 0 ? `${base} ${extra}` : extra
}

/**
 * Synthesizes preview prop overrides for `previewState` by combining part capability defaults
 * (`disabled`, `loading`, `empty`, `rows`, `items`, `data`) with any explicit `node.states` prop
 * overrides. Returns `undefined` when inactive so normal renders allocate nothing.
 */
export function resolvePreviewStateProps(
  previewState: IPreviewStateName | undefined,
  stateProps?: Partial<Readonly<Record<IPreviewStateName, Readonly<Record<string, unknown>>>>>,
  capabilities?: IPreviewStateCapabilities
): Readonly<Record<string, unknown>> | undefined {
  if (previewState === undefined) return undefined
  /** Combined preview prop overrides spread onto the part during state preview. */
  const out: Record<string, unknown> = {}
  if (previewState === 'disabled' && capabilities?.disabled === true) {
    out.disabled = true
  } else if (previewState === 'loading' && capabilities?.loading === true) {
    out.loading = true
  } else if (previewState === 'empty') {
    if (capabilities?.empty === true) out.empty = true
    if (capabilities?.rows === true) out.rows = []
    if (capabilities?.items === true) out.items = []
    if (capabilities?.data === true) out.data = []
  }
  /** Explicit metadata `node.states[previewState].props` overrides, if any. */
  const explicit = stateProps?.[previewState]
  if (explicit !== undefined) {
    Object.assign(out, explicit)
  }
  return Object.keys(out).length > 0 ? out : undefined
}
