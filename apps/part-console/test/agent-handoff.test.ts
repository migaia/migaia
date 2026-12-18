/**
 * A person hands the item selected on the project map to the project's agent: the panel sends its
 * address with a note, shows what the agent does next, and tells how to connect an agent. The panel
 * is its own fragment.
 */
import { existsSync, readFileSync } from 'node:fs'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { computeAgentHandoffView } from '../metadata/derives/agent-handoff-view.ts'
import { runFollowAgent } from '../metadata/effects/follow-agent.ts'
import { runHandToAgent } from '../metadata/effects/hand-to-agent.ts'
import { runOpenAgentHandoff } from '../metadata/effects/open-agent-handoff.ts'
import { initialUi } from '../metadata/stores/ui.ts'
import { isWhitelisted } from '../src/relay.ts'

/** Address the tests hand over. */
const STORE = 'store:orders-state'

afterEach(() => vi.unstubAllGlobals())

/** Store double over plain state. */
function store(state: Record<string, unknown>) {
  const held = { ...state }
  return {
    held,
    get: () => held,
    setField: (field: string, value: unknown) => {
      held[field] = value
    }
  }
}

/** Effect context of project `site` with the catalog operations `catalog`. */
function context(
  ui: Record<string, unknown>,
  catalog: Record<string, unknown>,
  detail?: Record<string, unknown>
) {
  vi.stubGlobal('location', { pathname: '/t/acme/w/shop/p/site' })
  return {
    detail,
    stores: { ui: store({ ...initialUi, ...ui }), session: store({ locale: 'zh' }) },
    resources: { catalog }
  } as any
}

describe('hand a map item to the agent', () => {
  it('relays focus and activity of a project', () => {
    const base = '/t/acme/w/shop/p/site/agent'
    expect(isWhitelisted('GET', `${base}/focus`)).toBe(true)
    expect(isWhitelisted('POST', `${base}/focus`)).toBe(true)
    expect(isWhitelisted('GET', `${base}/activity`)).toBe(true)
    expect(isWhitelisted('POST', `${base}/activity`)).toBe(false)
  })

  it('opens with what the agent already has and where it connects', async () => {
    const agentFocus = vi.fn(async () => ({
      focus: { address: STORE, note: '加字段', ts: 5 },
      endpoint: 'http://cloud/t/acme/w/shop/p/site/mcp'
    }))
    const ctx = context({}, { agentFocus })
    await runOpenAgentHandoff(ctx)
    expect(agentFocus).toHaveBeenCalledWith({ tenant: 'acme', workspace: 'shop', project: 'site' })
    expect(ctx.stores.ui.held).toMatchObject({
      agentPanelOpen: true,
      agentFocusAddress: STORE,
      agentFocusTs: 5,
      agentEndpoint: 'http://cloud/t/acme/w/shop/p/site/mcp'
    })
  })

  it('sends the address with the note and follows the agent from then on', async () => {
    const pointAgent = vi.fn(async () => ({ ok: true, focus: { address: STORE, ts: 9 } }))
    const ctx = context(
      { agentNote: ' 加一个状态字段 ', agentActivity: [{ seq: 1 }] },
      { pointAgent },
      { address: STORE }
    )
    await runHandToAgent(ctx)
    expect(pointAgent).toHaveBeenCalledWith({
      tenant: 'acme',
      workspace: 'shop',
      project: 'site',
      address: STORE,
      note: '加一个状态字段'
    })
    expect(ctx.stores.ui.held).toMatchObject({
      agentFocusAddress: STORE,
      agentFocusTs: 9,
      agentNote: '',
      agentActivity: [],
      agentBusy: false,
      agentError: ''
    })
  })

  it('keeps the note and says so when the service refuses', async () => {
    const pointAgent = vi.fn(async () => ({ ok: false, code: 'FORBIDDEN' }))
    const ctx = context({ agentNote: 'x' }, { pointAgent }, { address: STORE })
    await runHandToAgent(ctx)
    expect(ctx.stores.ui.held.agentNote).toBe('x')
    expect(ctx.stores.ui.held.agentFocusAddress).toBe('')
    expect(ctx.stores.ui.held.agentError).not.toBe('')
    expect(ctx.stores.ui.held.agentBusy).toBe(false)
  })

  it('takes the assignment back with an empty address', async () => {
    const pointAgent = vi.fn(async () => ({ ok: true, focus: null }))
    const ctx = context({ agentFocusAddress: STORE, agentFocusTs: 9 }, { pointAgent }, {})
    await runHandToAgent(ctx)
    expect(ctx.stores.ui.held).toMatchObject({ agentFocusAddress: '', agentFocusTs: 0 })
  })

  it('adds only the calls made since the hand-over, newest first', async () => {
    const agentActivity = vi.fn(async () => ({
      cursor: 4,
      items: [
        { seq: 2, tool: 'graph_node', type: 'read', addresses: ['node:home/a'], ts: 3 },
        { seq: 3, tool: 'graph_store', type: 'read', addresses: [STORE], ts: 10 },
        { seq: 4, tool: 'edit_unit_config', type: 'edit', addresses: [STORE], ts: 11 }
      ]
    }))
    const ctx = context(
      { agentFocusAddress: STORE, agentFocusTs: 9, agentCursor: 1 },
      { agentActivity }
    )
    await runFollowAgent(ctx)
    expect(agentActivity).toHaveBeenCalledWith({
      tenant: 'acme',
      workspace: 'shop',
      project: 'site',
      after: 1
    })
    expect(ctx.stores.ui.held.agentCursor).toBe(4)
    expect(ctx.stores.ui.held.agentActivity.map((c: { seq: number }) => c.seq)).toEqual([4, 3])
  })

  it('tells the state in words and gives a ready command without a secret', () => {
    const view = (ui: Record<string, unknown>) =>
      computeAgentHandoffView({ session: { locale: 'zh' }, ui: { ...initialUi, ...ui } })
    expect(view({}).isAssigned).toBe(false)
    expect(view({}).canSend).toBe(true)
    expect(view({ agentBusy: true }).canSend).toBe(false)
    const waiting = view({ agentFocusAddress: STORE, agentFocusTs: 9 })
    const working = view({
      agentFocusAddress: STORE,
      agentFocusTs: 9,
      agentActivity: [{ seq: 3, tool: 'graph_store', type: 'read', addresses: [STORE], ts: 10 }]
    })
    expect(waiting.statusText).not.toBe(working.statusText)
    expect(working.activityRows).toEqual([{ id: '3', action: '读取', target: STORE }])
    const { connectCommand } = view({ agentEndpoint: 'http://cloud/mcp' })
    expect(connectCommand).toContain('http://cloud/mcp')
    expect(connectCommand).toContain('$TIANSHU_TOKEN')
  })

  it('is a fragment the map panel shows for every item', () => {
    const file = new URL('../metadata/fragments/agent-handoff.json', import.meta.url)
    expect(existsSync(file)).toBe(true)
    expect(readFileSync(file, 'utf8')).toContain('"studio:remote-watch"')
    const metadata = ['pages/workspaces-projects.json', 'fragments/map-inspector.json']
      .map((path) => new URL(`../metadata/${path}`, import.meta.url))
      .filter((path) => existsSync(path))
      .map((path) => readFileSync(path, 'utf8'))
      .join('\n')
    expect(metadata).toContain('"fragment": "agent-handoff"')
  })
})
