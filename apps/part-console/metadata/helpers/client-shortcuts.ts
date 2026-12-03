/** Console keyboard shortcut bindings and Project Map node-detail selection watcher. */
import { defineHelper } from '@migaia/part-host'
import { focusElement, registerKeyboardShortcuts } from '@migaia/part-plugin-dom'
import type { IConsoleSyncStore } from './client-sync-fetch.ts'

/** Subscribable store handle accepted by console shortcut and selection watchers. */
export type ISubscribableSyncStore = IConsoleSyncStore & {
  readonly subscribe: (fn: () => void) => () => void
}

/** Registers Console global shortcuts (`Cmd/Ctrl+K`, `Escape`, `F6`) via `@migaia/part-plugin-dom`. */
export function bindConsoleShortcuts(uiStore: ISubscribableSyncStore): () => void {
  return registerKeyboardShortcuts([
    {
      combo: 'mod+k',
      preventDefault: true,
      run: () => {
        uiStore.setField('paletteQuery', '')
        uiStore.setField('paletteOpen', !uiStore.get().paletteOpen)
      }
    },
    {
      combo: 'Escape',
      run: () => {
        uiStore.setField('menuOpen', false)
        uiStore.setField('tenantMenuOpen', false)
        uiStore.setField('paletteOpen', false)
      }
    },
    {
      combo: 'F6',
      preventDefault: true,
      run: () => {
        focusElement('main')
      }
    }
  ])
}

/** Synchronizes `catalog.nodeDetail` whenever `ui.selectedNodeId` changes. */
export class MapNodeSelectionSync {
  /** UI store exposing `selectedNodeId`. */
  readonly #ui: ISubscribableSyncStore
  /** Catalog store receiving `nodeDetail`. */
  readonly #catalog: ISubscribableSyncStore
  /** Catalog fetcher resolving one map node's contract and relations. */
  readonly #fetchMapNode: (a: { readonly id: string }) => Promise<unknown>
  /** Last selected node id processed to avoid duplicate fetches. */
  #lastNodeId = ''

  /** Stores dependencies without subscribing until `start()`. */
  constructor(
    ui: ISubscribableSyncStore,
    catalog: ISubscribableSyncStore,
    fetchMapNode: (a: { readonly id: string }) => Promise<unknown>
  ) {
    this.#ui = ui
    this.#catalog = catalog
    this.#fetchMapNode = fetchMapNode
  }

  /** Fetches node details for `nodeId` and writes them while `nodeId` remains active. */
  async #load(nodeId: string): Promise<void> {
    const detail = await this.#fetchMapNode({ id: nodeId })
    if (String(this.#ui.get().selectedNodeId ?? '') === nodeId) {
      this.#catalog.setField('nodeDetail', detail ?? null)
    }
  }

  /** Syncs `nodeDetail` on `selectedNodeId` transitions. */
  #sync(): void {
    const id = String(this.#ui.get().selectedNodeId ?? '')
    if (id === this.#lastNodeId) return
    this.#lastNodeId = id
    if (id === '') this.#catalog.setField('nodeDetail', null)
    else void this.#load(id)
  }

  /** Subscribes to `ui` store changes and returns the unsubscribe disposer. */
  start(): () => void {
    return this.#ui.subscribe(() => this.#sync())
  }
}

export default defineHelper({})
