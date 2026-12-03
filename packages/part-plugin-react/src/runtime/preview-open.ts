/**
 * Dev-only overlay open-state preview (`@migaia/part-plugin-react/runtime`): the editor canvas
 * opens one overlay node in the preview frame with `part-preview:set-open`, and the generated
 * overlay node spreads `usePreviewOpenProps(nodeId)` after its own props, so it shows open without
 * any write to metadata. When the overlay asks to close in the preview (Escape, outside click), the
 * state clears and the editor is told with `part-preview:open-closed`. Never imported in production
 * codegen.
 */
import { useSyncExternalStore } from 'react'

/** `postMessage` type the editor sends to open (`open: true`) or close one overlay node. */
export const PREVIEW_OPEN_MESSAGE_TYPE = 'part-preview:set-open'

/** `postMessage` type the preview sends its parent when a previewed overlay closed itself. */
export const PREVIEW_OPEN_CLOSED_MESSAGE_TYPE = 'part-preview:open-closed'

/** Props forcing an overlay open; `onOpenChange(false)` ends the preview. */
export type IPreviewOpenProps = {
  readonly open: true
  readonly onOpenChange: (open: boolean) => void
}

/**
 * Per-window registry of the overlay nodes the editor opened, with one stable props object per open
 * node and per-node subscriber buckets so only the affected node re-renders.
 */
class PreviewOpenRegistry {
  /** Props object of each open node; its identity is stable while the node stays open. */
  readonly #open = new Map<string, IPreviewOpenProps>()
  /** Subscriber sets keyed by node id. */
  readonly #listeners = new Map<string, Set<() => void>>()
  /** True once the `window` message listener is attached. */
  #attached = false

  /** Applies an editor `part-preview:set-open` message; other messages are ignored. */
  readonly #handleMessage = (event: MessageEvent): void => {
    const data = event.data as Readonly<Record<string, unknown>> | null
    if (data === null || typeof data !== 'object' || data.type !== PREVIEW_OPEN_MESSAGE_TYPE) return
    if (typeof data.nodeId !== 'string' || data.nodeId.length === 0) return
    this.set(data.nodeId, data.open === true)
  }

  /**
   * Starts listening at module load, so an open message sent on the frame's `load` is kept even
   * before any overlay node renders and subscribes.
   */
  constructor() {
    this.#ensureAttached()
  }

  /** Attaches the `window` message listener once, in a browser. */
  #ensureAttached(): void {
    if (this.#attached || typeof window === 'undefined') return
    this.#attached = true
    window.addEventListener('message', this.#handleMessage)
  }

  /** Notifies the subscribers of `nodeId`. */
  #notify(nodeId: string): void {
    for (const listener of this.#listeners.get(nodeId) ?? []) listener()
  }

  /** Open props of `nodeId`, or undefined when it is not previewed open. */
  get(nodeId: string): IPreviewOpenProps | undefined {
    return this.#open.get(nodeId)
  }

  /** Opens or closes the preview of `nodeId` and notifies its subscribers on a change. */
  set(nodeId: string, open: boolean): void {
    if (open === this.#open.has(nodeId)) return
    if (open)
      this.#open.set(nodeId, {
        open: true,
        onOpenChange: (next) => this.#onOverlayOpenChange(nodeId, next)
      })
    else this.#open.delete(nodeId)
    this.#notify(nodeId)
  }

  /**
   * Handles the overlay's own open change while previewed: a close request ends the preview and is
   * reported to the editor window so its toggle unpresses.
   */
  #onOverlayOpenChange(nodeId: string, open: boolean): void {
    if (open || !this.#open.has(nodeId)) return
    this.set(nodeId, false)
    window.parent.postMessage({ type: PREVIEW_OPEN_CLOSED_MESSAGE_TYPE, nodeId }, '*')
  }

  /** Subscribes `listener` to open-state changes of `nodeId`; returns the unsubscribe function. */
  subscribe(nodeId: string, listener: () => void): () => void {
    this.#ensureAttached()
    /** Subscriber set of `nodeId`. */
    const bucket = this.#listeners.get(nodeId) ?? new Set<() => void>()
    this.#listeners.set(nodeId, bucket)
    bucket.add(listener)
    return () => this.#unsubscribe(nodeId, listener)
  }

  /** Removes `listener` from `nodeId`'s subscribers, dropping an empty set. */
  #unsubscribe(nodeId: string, listener: () => void): void {
    const bucket = this.#listeners.get(nodeId)
    if (bucket === undefined) return
    bucket.delete(listener)
    if (bucket.size === 0) this.#listeners.delete(nodeId)
  }
}

/** Singleton overlay open-state registry of the current preview window. */
const previewOpenRegistry = new PreviewOpenRegistry()

/** Subscribes `listener` to the preview open state of `nodeId`. */
export function subscribePreviewOpen(nodeId: string, listener: () => void): () => void {
  return previewOpenRegistry.subscribe(nodeId, listener)
}

/** Open props of `nodeId` while the editor previews it open, else undefined. */
export function previewOpenProps(nodeId: string): IPreviewOpenProps | undefined {
  return previewOpenRegistry.get(nodeId)
}

/** Subscribes a generated dev overlay node to its preview open state. */
export function usePreviewOpenProps(nodeId: string): IPreviewOpenProps | undefined {
  return useSyncExternalStore(
    (onStoreChange) => previewOpenRegistry.subscribe(nodeId, onStoreChange),
    () => previewOpenRegistry.get(nodeId),
    () => undefined
  )
}
