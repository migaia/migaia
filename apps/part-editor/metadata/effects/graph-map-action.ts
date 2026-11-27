/**
 * Handles bidirectional Graph Map selection, hover trace/impact lighting, "point agent here"
 * focus reporting (`POST /__part/agent/focus`), and incoming `tianshu:agent-map` HMR payloads.
 */
import { defineEffect } from '@migaia/part-host'
import type { IProjectEffectContext } from '../.generated/project-types.d.ts'
import type { IAgentActivityItem } from '../stores/ui.ts'

/** Maximum recent agent activity entries retained in the UI panel. */
const MAX_ACTIVITY = 12

/** Inbound HMR payload matching `@migaia/part-host/vite`'s `IAgentMapHmrPayload`. */
type IAgentMapPayload =
  | {
      readonly channel: 'activity'
      readonly type: 'read' | 'edit' | 'check' | 'impact'
      readonly tool: string
      readonly addresses: readonly string[]
      readonly trace?: readonly string[]
      readonly impact?: readonly string[]
      readonly edited?: readonly string[]
      readonly detail?: string
      readonly ts: number
    }
  | {
      readonly channel: 'focus'
      readonly focus: {
        readonly address: string
        readonly addresses: readonly string[]
        readonly note?: string
        readonly ts: number
      } | null
    }

/** Action payload dispatched by `graphics:graph-map-3d`, `shadcn:tianshu-graph-*`, or `studio:agent-map-panel`. */
type IGraphMapAction =
  | { readonly action: 'select'; readonly id?: string }
  | { readonly action: 'hover'; readonly id?: string | null }
  | { readonly action: 'searchChange'; readonly value?: string }
  | { readonly action: 'toggleKind'; readonly kind?: string }
  | { readonly action: 'depthChange'; readonly depth?: string | number }
  | { readonly action: 'openEditor'; readonly id?: string }
  | { readonly action: 'copyAddress'; readonly address?: string }
  | { readonly action: 'pointAgent'; readonly address?: string }
  | { readonly action: 'clearFocus' }
  | { readonly action: 'agentEvent'; readonly payload?: IAgentMapPayload }

/** Splits a canonical `<kind>:<id>` graph key into kind and id. */
function splitKey(key: string): { readonly kind: string; readonly id: string } | null {
  const idx = key.indexOf(':')
  if (idx <= 0) return null
  return { kind: key.slice(0, idx), id: key.slice(idx + 1) }
}

export default defineEffect({
  run: 'handleGraphMapAction',
  writes: ['draft', 'ui'],
  input: 'studio-action',
  result: 'studio-void'
})

/** Executes one graph-map interaction or agent-channel update. */
export async function handleGraphMapAction(
  ctx: IProjectEffectContext<'graph-map-action'>
): Promise<void> {
  /** Action descriptor from event detail. */
  const raw = ctx.detail as IGraphMapAction | { readonly id?: string } | undefined
  if (!raw || typeof raw !== 'object') return

  if ('action' in raw) {
    if (raw.action === 'hover') {
      const hoveredId = typeof raw.id === 'string' ? raw.id : ''
      ctx.stores.ui.update((u) => ({ ...u, graphHovered: hoveredId }))
      return
    }
    if (raw.action === 'searchChange') {
      const next = typeof raw.value === 'string' ? raw.value : ''
      ctx.stores.ui.update((u) => ({ ...u, graphSearch: next }))
      return
    }
    if (raw.action === 'toggleKind') {
      const kind = typeof raw.kind === 'string' ? raw.kind : ''
      if (!kind) return
      ctx.stores.ui.update((u) => {
        const current = (u.graphKinds as readonly string[] | undefined) ?? []
        const exists = current.includes(kind)
        return {
          ...u,
          graphKinds: exists ? current.filter((k) => k !== kind) : [...current, kind]
        }
      })
      return
    }
    if (raw.action === 'depthChange') {
      const parsed = Number(raw.depth)
      if (parsed === 1 || parsed === 2 || parsed === 3) {
        ctx.stores.ui.update((u) => ({ ...u, graphDepth: parsed }))
      }
      return
    }
    if (raw.action === 'openEditor') {
      const targetKey = typeof raw.id === 'string' ? raw.id : ''
      const parts = splitKey(targetKey)
      if (parts?.kind === 'node') {
        const slash = parts.id.indexOf('/')
        const nodeId = slash >= 0 ? parts.id.slice(slash + 1) : parts.id
        ctx.stores.draft.update((d) => ({ ...d, selected: nodeId }))
      }
      ctx.stores.ui.update((u) => ({
        ...u,
        tab: 'inspect',
        tabTransitionTick: ((u.tabTransitionTick as number | undefined) ?? 0) + 1
      }))
      return
    }
    if (raw.action === 'copyAddress') {
      const text = typeof raw.address === 'string' ? raw.address : ''
      if (text && typeof navigator !== 'undefined' && navigator.clipboard) {
        void navigator.clipboard.writeText(text).catch(() => undefined)
      }
      return
    }
    if (raw.action === 'pointAgent') {
      const address = raw.address
      if (!address) return
      ctx.stores.ui.update((u) => ({ ...u, agentFocus: [address] }))
      if (typeof fetch === 'function') {
        await fetch('/__part/agent/focus', {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ address, addresses: [address] })
        }).catch(() => undefined)
      }
      return
    }
    if (raw.action === 'clearFocus') {
      ctx.stores.ui.update((u) => ({ ...u, agentFocus: [] }))
      if (typeof fetch === 'function') {
        await fetch('/__part/agent/focus', {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ clear: true })
        }).catch(() => undefined)
      }
      return
    }
    if (raw.action === 'agentEvent' && raw.payload !== undefined) {
      applyAgentPayload(ctx, raw.payload)
      return
    }
  }

  /** Default / `select` action: synchronize map selection with canvas & outline. */
  const selectedKey =
    typeof (raw as { readonly id?: unknown }).id === 'string'
      ? (raw as { readonly id: string }).id
      : typeof ctx.detail === 'object' && ctx.detail !== null && 'id' in ctx.detail
        ? String((ctx.detail as { readonly id?: unknown }).id ?? '')
        : ''
  if (selectedKey === '') return
  const parts = splitKey(selectedKey)
  if (parts === null) return
  ctx.stores.ui.update((u) => ({
    ...u,
    queryKind: parts.kind,
    queryId: parts.id
  }))
  if (parts.kind === 'node') {
    const slash = parts.id.indexOf('/')
    const nodeId = slash >= 0 ? parts.id.slice(slash + 1) : parts.id
    ctx.stores.draft.update((d) => ({ ...d, selected: nodeId }))
  }
}

/** Applies one `tianshu:agent-map` HMR payload to `ui` store state. */
function applyAgentPayload(
  ctx: IProjectEffectContext<'graph-map-action'>,
  payload: IAgentMapPayload
): void {
  if (payload.channel === 'focus') {
    const focusIds = payload.focus ? [...payload.focus.addresses] : []
    ctx.stores.ui.update((u) => ({ ...u, agentFocus: focusIds }))
    return
  }
  const trailIds = [
    ...payload.addresses,
    ...(payload.trace ?? []),
    ...(payload.impact ?? [])
  ]
  const pulseIds = payload.edited ? [...payload.edited] : payload.type === 'edit' ? [...payload.addresses] : []
  const entry: IAgentActivityItem = {
    type: payload.type,
    tool: payload.tool,
    addresses: payload.addresses,
    detail: payload.detail,
    ts: payload.ts
  }
  ctx.stores.ui.update((u) => ({
    ...u,
    agentTrail: trailIds,
    agentPulse: pulseIds,
    agentActivity: [entry, ...((u.agentActivity as readonly IAgentActivityItem[] | undefined) ?? [])].slice(
      0,
      MAX_ACTIVITY
    )
  }))
}
