/**
 * Agent map controls & activity list: subscribes to Vite HMR `tianshu:agent-map` (and window
 * CustomEvent bridge), exposes the "Point agent here" focus action, and lists recent agent steps.
 */
import { useEffect } from 'react'
import { definePart, type IRootProps } from '@migaia/part-host'
import { Button } from '@migaia/part-plugin-shadcn/ui/button'
import type { IAgentActivityItem } from '../../studio-helpers/types-ext.ts'

/** Canonical Vite HMR custom event name shared with `@migaia/part-host/vite`. */
const AGENT_MAP_HMR_EVENT = 'tianshu:agent-map'

/** Props accepted by `AgentMapPanel`. */
type IAgentMapPanelProps = {
  readonly selectedAddress?: string
  readonly focusIds?: readonly string[]
  readonly activity?: readonly IAgentActivityItem[]
  readonly pointLabel?: string
  readonly clearLabel?: string
  readonly activityTitle?: string
  readonly emptyLabel?: string
  readonly onPointAgent?: (detail: {
    readonly action: 'pointAgent'
    readonly address: string
  }) => void
  readonly onClearFocus?: (detail: { readonly action: 'clearFocus' }) => void
  readonly onAgentEvent?: (detail: {
    readonly action: 'agentEvent'
    readonly payload: unknown
  }) => void
} & IRootProps

export default definePart({
  examples: [
    { selectedAddress: 'page:home', pointLabel: 'Point agent here', activityTitle: 'Activity' }
  ],
  library: 'studio',
  component: 'AgentMapPanel',
  props: {
    selectedAddress: 'string',
    focusIds: 'array',
    activity: 'array',
    pointLabel: 'string',
    clearLabel: 'string',
    activityTitle: 'string',
    emptyLabel: 'string'
  },
  events: ['pointAgent', 'clearFocus', 'agentEvent'],
  eventPayloads: {
    pointAgent: 'studio-action',
    clearFocus: 'studio-action',
    agentEvent: 'studio-action'
  }
})

/** Minimal Vite HMR client handle exposed on `import.meta.hot`. */
type IViteHotLike = {
  readonly on: (event: string, cb: (data: unknown) => void) => void
  readonly off?: (event: string, cb: (data: unknown) => void) => void
}

/** Manages Vite HMR and window CustomEvent subscriptions for `tianshu:agent-map`. */
class AgentMapSubscription {
  /** Callback invoked whenever an agent activity or focus payload arrives. */
  readonly #onEvent: (detail: { readonly action: 'agentEvent'; readonly payload: unknown }) => void
  /** Active Vite HMR handle when running in dev mode. */
  readonly #hot: IViteHotLike | undefined

  /** Subscribes immediately on construction. */
  constructor(
    onEvent: (detail: { readonly action: 'agentEvent'; readonly payload: unknown }) => void
  ) {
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

/**
 * Renders "Point agent here" focus controls and recent agent activity synced via
 * `tianshu:agent-map`.
 */
export function AgentMapPanel(props: IAgentMapPanelProps) {
  const { onAgentEvent } = props

  useEffect(() => {
    if (!onAgentEvent) return
    const sub = new AgentMapSubscription(onAgentEvent)
    return () => sub.dispose()
  }, [onAgentEvent])

  const selected = props.selectedAddress ?? ''
  const focusIds = props.focusIds ?? []
  const activity = props.activity ?? []

  return (
    <div {...(props.attrs as object)} style={props.style} className="grid gap-2">
      <div className="flex items-center gap-1.5">
        <Button
          type="button"
          size="xs"
          variant="default"
          data-testid="graph-point-agent"
          disabled={selected === ''}
          onClick={() => {
            if (selected !== '') props.onPointAgent?.({ action: 'pointAgent', address: selected })
          }}
        >
          {props.pointLabel ?? 'Point agent here'}
        </Button>
        {focusIds.length > 0 ? (
          <Button
            type="button"
            size="xs"
            variant="outline"
            data-testid="graph-clear-focus"
            onClick={() => props.onClearFocus?.({ action: 'clearFocus' })}
          >
            {props.clearLabel ?? 'Clear focus'}
          </Button>
        ) : null}
      </div>
      {focusIds.length > 0 ? (
        <div
          data-testid="graph-focus-badge"
          className="rounded border border-primary/40 bg-primary/10 px-2 py-1 font-mono text-[11px] text-foreground"
        >
          {focusIds.join(', ')}
        </div>
      ) : null}
      <div className="grid gap-1" data-testid="graph-agent-activity">
        <div className="text-[11px] font-medium text-muted-foreground">
          {props.activityTitle ?? 'Agent activity'}
        </div>
        {activity.length === 0 ? (
          <div className="text-[11px] text-muted-foreground">
            {props.emptyLabel ?? 'No agent activity yet'}
          </div>
        ) : (
          <ul className="grid gap-1 text-[11px]">
            {activity.map((item, idx) => (
              <li
                key={`${item.tool}-${item.ts}-${idx}`}
                className="flex items-center justify-between gap-2 rounded border border-border bg-card px-2 py-1 font-mono"
              >
                <span className="truncate text-foreground">{item.tool}</span>
                <span className="truncate text-muted-foreground">{item.addresses.join(', ')}</span>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  )
}
