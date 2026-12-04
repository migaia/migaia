/**
 * `studio:agent-map-bridge` forwards `tianshu:agent-map` payloads (Vite HMR in dev, or a window
 * CustomEvent) as `agentEvent`, renders nothing, and stops forwarding once unmounted. Metadata
 * cannot subscribe to an outside event channel, so this is a declared escape leaf.
 */
import { act, createElement } from 'react'
import { afterEach, describe, expect, it } from 'vitest'
import bridgePart, { AgentMapBridge } from '../src/parts/agent-map-bridge/index.tsx'
import { mounted, mountWindow, unmountWindow } from './jsdom-window.ts'

afterEach(unmountWindow)

describe('agent map bridge', () => {
  it('declares an escape and only the agentEvent event', () => {
    /** Part metadata as declared. */
    const meta = bridgePart as unknown as {
      readonly escape?: { readonly kind: string }
      readonly events: readonly string[]
    }
    expect([meta.escape?.kind, meta.events]).toEqual(['third-party', ['agentEvent']])
  })

  it('forwards window payloads while mounted and renders nothing', async () => {
    /** Events the bridge emitted. */
    const events: unknown[] = []
    const win = mountWindow()
    const { createRoot } = await import('react-dom/client')
    /** Mount point. */
    const host = win.document.getElementById('root') as HTMLElement
    mounted.root = createRoot(host)
    act(() =>
      mounted.root?.render(
        createElement(AgentMapBridge, { onAgentEvent: (detail) => events.push(detail) })
      )
    )
    act(() => {
      win.dispatchEvent(new win.CustomEvent('tianshu:agent-map', { detail: { tool: 'read' } }))
    })
    /** Markup the bridge rendered. */
    const html = host.innerHTML
    act(() => mounted.root?.render(createElement('div')))
    act(() => {
      win.dispatchEvent(new win.CustomEvent('tianshu:agent-map', { detail: { tool: 'late' } }))
    })
    expect([html, events]).toEqual(['', [{ action: 'agentEvent', payload: { tool: 'read' } }]])
  })
})
