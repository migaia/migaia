// @vitest-environment jsdom
/**
 * `PageAgent.snapshot` asks `authorize` first, then lists every registered target still in the
 * document with its accessible name (aria-label, else trimmed text), role, value, disabled state,
 * row and declared actions, plus one text line per node; each call writes one audit record.
 */
import { afterEach, describe, expect, it } from 'vitest'
import {
  AgentRegistry,
  CoreErrorCode,
  PageAgent,
  type IAgentAuditRecord,
  type IAgentRequest,
  type ICodedError
} from '../src/index.ts'

afterEach(() => {
  document.body.innerHTML = ''
})

/** Appends `html` to the body and returns its first element. */
function mount(html: string): Element {
  /** Holder of the markup. */
  const holder = document.createElement('div')
  holder.innerHTML = html
  document.body.append(holder)
  return holder
}

/** Registry with a button row, a search box and a detached node. */
function pageRegistry(): AgentRegistry {
  /** Registry under test. */
  const registry = new AgentRegistry()
  /** Advance button of row 0. */
  const button = mount('<button>  Advance\n  order  </button>')
  /** Search box. */
  const search = mount('<input aria-label="Search orders" value="aurora" disabled>')
  registry.register({
    address: 'node:orders/advance',
    itemIndex: 0,
    part: 'shadcn:button',
    describe: 'Advance this order',
    events: { press: { kind: 'write', run: () => undefined } },
    element: () => button
  })
  registry.register({
    address: 'node:orders/search',
    part: 'shadcn:input',
    events: { change: { kind: 'write', run: () => undefined } },
    element: () => search
  })
  registry.register({
    address: 'node:orders/gone',
    part: 'shadcn:button',
    events: { press: { kind: 'ui', run: () => undefined } },
    element: () => document.createElement('button')
  })
  return registry
}

describe('PageAgent.snapshot', () => {
  it('lists attached targets with name, role, value, state and actions', async () => {
    /** Audit records. */
    const audit: IAgentAuditRecord[] = []
    /** Requests seen by authorize. */
    const asked: IAgentRequest[] = []
    /** Agent under test. */
    const agent = new PageAgent({
      agent: 'support-bot',
      registry: pageRegistry(),
      authorize: (request) => {
        asked.push(request)
        return true
      },
      audit: (record) => audit.push(record)
    })
    /** Snapshot. */
    const snap = await agent.snapshot()
    expect(asked).toEqual([{ op: 'snapshot', agent: 'support-bot' }])
    expect(snap.nodes).toEqual([
      {
        address: 'node:orders/advance',
        itemIndex: 0,
        part: 'shadcn:button',
        role: 'button',
        name: 'Advance order',
        disabled: false,
        describe: 'Advance this order',
        actions: [{ event: 'press', kind: 'write' }]
      },
      {
        address: 'node:orders/search',
        part: 'shadcn:input',
        role: 'textbox',
        name: 'Search orders',
        value: 'aurora',
        disabled: true,
        actions: [{ event: 'change', kind: 'write' }]
      }
    ])
    expect(snap.text.split('\n')).toEqual([
      '[node:orders/advance#0] button "Advance order" actions: press(write) — Advance this order',
      '[node:orders/search] textbox "Search orders" = aurora (disabled) actions: change(write)'
    ])
    expect(audit).toEqual([
      { at: expect.any(String), agent: 'support-bot', op: 'snapshot', outcome: 'ok' }
    ])
  })

  it('refuses when authorize says no and audits the refusal', async () => {
    /** Audit records. */
    const audit: IAgentAuditRecord[] = []
    /** Agent under test. */
    const agent = new PageAgent({
      agent: 'support-bot',
      registry: pageRegistry(),
      authorize: () => false,
      audit: (record) => audit.push(record)
    })
    /** Refusal. */
    const error = (await agent.snapshot().catch((e: unknown) => e)) as ICodedError
    expect(error.code).toBe(CoreErrorCode.AGENT_ACTION_DENIED)
    expect(audit).toEqual([
      {
        at: expect.any(String),
        agent: 'support-bot',
        op: 'snapshot',
        outcome: 'denied',
        code: CoreErrorCode.AGENT_ACTION_DENIED
      }
    ])
  })
})
