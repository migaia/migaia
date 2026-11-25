/**
 * Dev-only Partom Devtools floating drawer provider (`plugins/devtools/panel.tsx`, `parts R6`).
 * Renders `{children}` alongside a collapsible drawer with Bindings by Node, Event Chains, and
 * Stores tabs. Never imported or bundled in production builds.
 */
import { useCallback, useState, useSyncExternalStore, type MouseEvent, type ReactNode } from 'react'
import {
  buildStudioJumpUrl,
  collectVisibleNodeBindings,
  DevtoolsTab,
  formatJsonPreview
} from './format.ts'
import { devtoolsController, type DevtoolsController } from './runtime.ts'

/** Props accepted by `DevtoolsProvider`. */
export type IDevtoolsProviderProps = {
  /** Project identifier (`<org>/<name>`) used for jump-to-metadata links. */
  readonly project?: string
  /** Optional initial drawer open state (default `false`). */
  readonly defaultOpen?: boolean
  /** Optional isolated controller instance (defaults to shared `devtoolsController`). */
  readonly controller?: DevtoolsController
  /** Application subtree wrapped by `DevtoolsProvider`. */
  readonly children?: ReactNode
}

/** Tab button metadata rendered in the Devtools drawer header. */
const TABS: ReadonlyArray<{ readonly id: DevtoolsTab; readonly label: string }> = [
  { id: DevtoolsTab.bindings, label: 'Bindings by Node' },
  { id: DevtoolsTab.chains, label: 'Event Chains' },
  { id: DevtoolsTab.stores, label: 'Stores' }
]

/** Root dev-only provider rendering application children and the collapsible Partom Devtools drawer. */
export function DevtoolsProvider(props: IDevtoolsProviderProps) {
  /** Active Devtools telemetry controller. */
  const controller = props.controller ?? devtoolsController
  /** Reactive Devtools snapshot synchronized via `useSyncExternalStore`. */
  const snapshot = useSyncExternalStore(controller.subscribe, controller.get)
  /** Drawer open/collapsed toggle state. */
  const [open, setOpen] = useState(props.defaultOpen === true)
  /** Active Devtools panel tab. */
  const [activeTab, setActiveTab] = useState<DevtoolsTab>(DevtoolsTab.bindings)
  /** Switches to the tab named by the clicked button's `data-tab`. */
  const selectTab = useCallback(
    (event: MouseEvent<HTMLButtonElement>) =>
      setActiveTab(event.currentTarget.dataset.tab as DevtoolsTab),
    []
  )
  /** Active project identifier for Studio metadata jump links. */
  const projectId = props.project ?? 'acme/orders-app'
  /** Combined registered and dev-DOM visible node binding entries (computed when drawer is open). */
  const nodes =
    open && activeTab === DevtoolsTab.bindings
      ? collectVisibleNodeBindings(snapshot.nodes, projectId)
      : []

  return (
    <>
      {props.children}
      <div className="fixed bottom-3 right-3 z-50 font-sans text-xs">
        <button
          type="button"
          data-testid="partom-devtools-toggle"
          onClick={() => setOpen(!open)}
          className="rounded-md border border-slate-700 bg-slate-900 px-3 py-1.5 font-medium text-slate-100 shadow-lg hover:bg-slate-800"
        >
          {open ? 'Close Devtools' : 'Partom Devtools'}
        </button>
        {open ? (
          <aside
            data-testid="partom-devtools-panel"
            aria-label="Partom Devtools"
            className="mt-2 flex max-h-[65vh] w-[420px] max-w-[92vw] flex-col overflow-hidden rounded-lg border border-slate-700 bg-slate-950 text-slate-100 shadow-2xl"
          >
            <header className="flex items-center justify-between border-b border-slate-800 px-3 py-2">
              <div className="flex items-center gap-1">
                {TABS.map((tab) => (
                  <button
                    key={tab.id}
                    type="button"
                    data-testid={`partom-devtools-tab-${tab.id}`}
                    data-active={activeTab === tab.id ? 'true' : 'false'}
                    data-tab={tab.id}
                    onClick={selectTab}
                    className={
                      activeTab === tab.id
                        ? 'rounded bg-slate-800 px-2 py-1 font-medium text-white'
                        : 'rounded px-2 py-1 text-slate-400 hover:text-slate-200'
                    }
                  >
                    {tab.label}
                  </button>
                ))}
              </div>
              {activeTab === DevtoolsTab.chains ? (
                <button
                  type="button"
                  data-testid="partom-devtools-clear-chains"
                  onClick={controller.clearChains}
                  className="rounded border border-slate-700 px-2 py-0.5 text-[11px] text-slate-300 hover:bg-slate-800"
                >
                  Clear
                </button>
              ) : activeTab === DevtoolsTab.stores ? (
                <button
                  type="button"
                  data-testid="partom-devtools-refresh-stores"
                  onClick={controller.refreshStores}
                  className="rounded border border-slate-700 px-2 py-0.5 text-[11px] text-slate-300 hover:bg-slate-800"
                >
                  Refresh
                </button>
              ) : null}
            </header>
            <div className="flex-1 space-y-2 overflow-auto p-3">
              {activeTab === DevtoolsTab.bindings ? (
                nodes.length === 0 ? (
                  <p className="text-slate-400">No node bindings recorded.</p>
                ) : (
                  nodes.map((node) => (
                    <div
                      key={node.nodeId}
                      data-testid={`partom-devtools-node-${node.nodeId}`}
                      className="rounded border border-slate-800 bg-slate-900/70 p-2"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-mono font-semibold text-sky-300">{node.nodeId}</span>
                        <a
                          href={buildStudioJumpUrl(
                            node.project ?? projectId,
                            node.page,
                            node.nodeId
                          )}
                          data-testid={`partom-devtools-jump-${node.nodeId}`}
                          className="text-[11px] text-emerald-400 underline hover:text-emerald-300"
                        >
                          Jump to metadata
                        </a>
                      </div>
                      <div className="mt-1 text-[11px] text-slate-400">
                        <span>part: {node.part}</span>
                        {node.sourcePath ? (
                          <span className="ml-2">source: {node.sourcePath}</span>
                        ) : null}
                      </div>
                      {node.stores.length > 0 ? (
                        <div className="mt-1 text-[11px] text-amber-300">
                          stores: {node.stores.join(', ')}
                        </div>
                      ) : null}
                      {node.derives.length > 0 ? (
                        <div className="mt-0.5 text-[11px] text-violet-300">
                          derives: {node.derives.join(', ')}
                        </div>
                      ) : null}
                    </div>
                  ))
                )
              ) : activeTab === DevtoolsTab.chains ? (
                snapshot.chains.length === 0 ? (
                  <p className="text-slate-400">No event-chain executions recorded.</p>
                ) : (
                  snapshot.chains.map((entry) => (
                    <div
                      key={entry.id}
                      data-testid={`partom-devtools-chain-${entry.id}`}
                      className="rounded border border-slate-800 bg-slate-900/70 p-2"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-mono text-sky-300">
                          {entry.nodeId} · {entry.event}
                        </span>
                        <span className={entry.ok ? 'text-emerald-400' : 'text-rose-400'}>
                          {entry.ok ? 'OK' : 'ERR'} · {entry.durationMs.toFixed(1)}ms
                        </span>
                      </div>
                      <div className="mt-1 text-[11px] text-slate-400">
                        steps ({entry.stepCount}):{' '}
                        {entry.steps.length > 0 ? entry.steps.join(' -> ') : 'none'}
                      </div>
                      {entry.error ? (
                        <div className="mt-1 text-[11px] text-rose-300">{entry.error}</div>
                      ) : null}
                    </div>
                  ))
                )
              ) : snapshot.stores.length === 0 ? (
                <p className="text-slate-400">No store inspectors registered.</p>
              ) : (
                snapshot.stores.map((store) => (
                  <div
                    key={store.id}
                    data-testid={`partom-devtools-store-${store.id}`}
                    className="rounded border border-slate-800 bg-slate-900/70 p-2"
                  >
                    <div className="font-mono font-semibold text-amber-300">{store.id}</div>
                    {store.error ? (
                      <div className="mt-1 text-[11px] text-rose-300">{store.error}</div>
                    ) : (
                      <pre className="mt-1 overflow-x-auto whitespace-pre-wrap break-all font-mono text-[11px] text-slate-300">
                        {formatJsonPreview(store.state)}
                      </pre>
                    )}
                  </div>
                ))
              )}
            </div>
          </aside>
        ) : null}
      </div>
    </>
  )
}
