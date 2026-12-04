/**
 * Agent map bridge (`studio:agent-map-bridge`): forwards `tianshu:agent-map` payloads from the Vite
 * HMR channel (dev) and the window CustomEvent bridge as `agentEvent`. It renders nothing; the
 * Graph tab draws the agent controls from metadata.
 */
import { useEffect } from 'react'
import { definePart } from '@migaia/part-host'

/** Canonical Vite HMR custom event name shared with `@migaia/part-host/vite`. */
const AGENT_MAP_HMR_EVENT = 'tianshu:agent-map'

/** Payload of the `agentEvent` event: one agent activity or focus message, as received. */
export type IAgentMapEvent = { readonly action: 'agentEvent'; readonly payload: unknown }

/** Props accepted by `AgentMapBridge`. */
export type IAgentMapBridgeProps = {
  readonly onAgentEvent?: (detail: IAgentMapEvent) => void
}

export default definePart({
  escape: {
    reason: 'subscribes to the Vite HMR channel and a window event, which metadata cannot',
    kind: 'third-party'
  },
  examples: [{}],
  library: 'studio',
  component: 'AgentMapBridge',
  props: {},
  events: ['agentEvent'],
  eventPayloads: { agentEvent: 'studio-action' }
})

/** Minimal Vite HMR client handle exposed on `import.meta.hot`. */
type IViteHotLike = {
  readonly on: (event: string, cb: (data: unknown) => void) => void
  readonly off?: (event: string, cb: (data: unknown) => void) => void
}

/** Manages Vite HMR and window CustomEvent subscriptions for `tianshu:agent-map`. */
class AgentMapSubscription {
  /** Callback invoked whenever an agent activity or focus payload arrives. */
  readonly #onEvent: (detail: IAgentMapEvent) => void
  /** Active Vite HMR handle when running in dev mode. */
  readonly #hot: IViteHotLike | undefined

  /** Subscribes immediately on construction. */
  constructor(onEvent: (detail: IAgentMapEvent) => void) {
    this.#onEvent = onEvent
    this.#hot = (import.meta as unknown as { readonly hot?: IViteHotLike }).hot
    this.#hot?.on(AGENT_MAP_HMR_EVENT, this.#handlePayload)
    if (typeof window !== 'undefined') {
      window.addEventListener(AGENT_MAP_HMR_EVENT, this.#handleWindowEvent)
    }
  }

  /** Forwards a raw HMR payload into the studio effect handler. */
  #handlePayload = (payload: unknown): void => {
    this.#onEvent({ action: 'agentEvent', payload })
  }

  /** Forwards a DOM `CustomEvent` payload into the studio effect handler. */
  #handleWindowEvent = (event: Event): void => {
    const custom = event as CustomEvent<unknown>
    if (custom.detail !== undefined) this.#handlePayload(custom.detail)
  }

  /** Unsubscribes all listeners. */
  dispose(): void {
    this.#hot?.off?.(AGENT_MAP_HMR_EVENT, this.#handlePayload)
    if (typeof window !== 'undefined') {
      window.removeEventListener(AGENT_MAP_HMR_EVENT, this.#handleWindowEvent)
    }
  }
}

/** Subscribes while mounted and forwards each `tianshu:agent-map` payload; renders nothing. */
export function AgentMapBridge(props: IAgentMapBridgeProps) {
  const { onAgentEvent } = props
  useEffect(() => {
    if (!onAgentEvent) return
    /** Live subscription, disposed on unmount or handler change. */
    const sub = new AgentMapSubscription(onAgentEvent)
    return () => sub.dispose()
  }, [onAgentEvent])
  return null
}
