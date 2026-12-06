// @vitest-environment jsdom
/**
 * `PageAgent.act` checks the target, the declared event and the disabled state, asks `authorize`,
 * then runs the handler. Each outcome has its code, keeps the original error on `cause`, and writes
 * exactly one audit record; an audit function that throws is reported without changing the outcome;
 * a target unmounted while authorization runs is unknown.
 */
import { afterEach, describe, expect, it } from 'vitest'
import {
  AgentRegistry,
  CoreErrorCode,
  onRuntimeError,
  PageAgent,
  type IAgentAuditRecord,
  type IAgentRequest,
  type ICodedError,
  type IPageAgentOptions
} from '../src/index.ts'

afterEach(() => {
  document.body.innerHTML = ''
})

/** Handler calls by detail. */
let runs: unknown[] = []

/** Registry with an enabled advance button, a disabled one and a throwing delete button. */
function pageRegistry(): { registry: AgentRegistry; offAdvance: () => void } {
  runs = []
  /** Registry under test. */
  const registry = new AgentRegistry()
  /** Enabled button. */
  const enabled = document.body.appendChild(document.createElement('button'))
  /** Disabled button. */
  const disabled = document.body.appendChild(document.createElement('button'))
  disabled.disabled = true
  /** Unregister of the advance target. */
  const offAdvance = registry.register({
    address: 'node:orders/advance',
    itemIndex: 0,
    part: 'shadcn:button',
    events: { press: { kind: 'write', run: (detail) => void runs.push(detail) } },
    element: () => enabled
  })
  registry.register({
    address: 'node:orders/locked',
    part: 'shadcn:button',
    events: { press: { kind: 'write', run: () => undefined } },
    element: () => disabled
  })
  registry.register({
    address: 'node:orders/delete',
    part: 'shadcn:button',
    events: {
      press: {
        kind: 'write',
        run: () => {
          throw new Error('boom')
        }
      }
    },
    element: () => enabled
  })
  return { registry, offAdvance }
}

/** Agent over `registry` with `authorize`, recording audit records into `audit`. */
function makeAgent(
  registry: AgentRegistry,
  authorize: IPageAgentOptions['authorize'],
  audit: IAgentAuditRecord[]
): PageAgent {
  return new PageAgent({ agent: 'ops-bot', registry, authorize, audit: (r) => audit.push(r) })
}

/** What `act` rejects with, or `undefined` when it resolves. */
async function failure(promise: Promise<void>): Promise<ICodedError | undefined> {
  try {
    await promise
    return undefined
  } catch (error) {
    return error as ICodedError
  }
}

describe('PageAgent.act', () => {
  it('runs an authorized declared action and audits it', async () => {
    const { registry } = pageRegistry()
    /** Audit records. */
    const audit: IAgentAuditRecord[] = []
    /** Requests seen by authorize. */
    const asked: IAgentRequest[] = []
    /** Agent under test. */
    const agent = makeAgent(
      registry,
      (r) => {
        asked.push(r)
        return true
      },
      audit
    )
    await agent.act({ address: 'node:orders/advance', itemIndex: 0, event: 'press', detail: 7 })
    expect(runs).toEqual([7])
    expect(asked).toEqual([
      {
        op: 'act',
        agent: 'ops-bot',
        address: 'node:orders/advance',
        itemIndex: 0,
        event: 'press',
        kind: 'write'
      }
    ])
    expect(audit).toEqual([
      {
        at: expect.any(String),
        agent: 'ops-bot',
        op: 'act',
        address: 'node:orders/advance',
        itemIndex: 0,
        event: 'press',
        kind: 'write',
        outcome: 'ok'
      }
    ])
  })

  it.each([
    [
      'an unknown address',
      'node:orders/nope',
      'press',
      CoreErrorCode.AGENT_TARGET_UNKNOWN,
      'failed'
    ],
    [
      'an undeclared event',
      'node:orders/advance',
      'hover',
      CoreErrorCode.AGENT_ACTION_UNTRUSTED,
      'denied'
    ],
    [
      'a disabled element',
      'node:orders/locked',
      'press',
      CoreErrorCode.AGENT_ACTION_DENIED,
      'denied'
    ]
  ])('refuses %s without asking or running', async (_label, address, event, code, outcome) => {
    const { registry } = pageRegistry()
    /** Audit records. */
    const audit: IAgentAuditRecord[] = []
    /** Authorize calls. */
    let asked = 0
    /** Agent under test. */
    const agent = makeAgent(registry, () => (asked += 1) > 0, audit)
    /** Row of the advance target. */
    const itemIndex = address === 'node:orders/advance' ? 0 : undefined
    /** Refusal. */
    const error = await failure(
      agent.act({ address, event, ...(itemIndex === undefined ? {} : { itemIndex }) })
    )
    expect(error?.code).toBe(code)
    expect(asked).toBe(0)
    expect(runs).toEqual([])
    expect(audit.map((r) => [r.outcome, r.code])).toEqual([[outcome, code]])
  })

  it('refuses when authorize returns false or throws, keeping the thrown error on cause', async () => {
    const { registry } = pageRegistry()
    /** Audit records. */
    const audit: IAgentAuditRecord[] = []
    /** Error thrown by authorize. */
    const thrown = new Error('no session')
    /** Request both agents make. */
    const request = { address: 'node:orders/advance', itemIndex: 0, event: 'press' }
    /** Refusal by a false answer. */
    const refused = await failure(makeAgent(registry, () => false, audit).act(request))
    /** Refusal by a throwing authorize. */
    const crashed = await failure(
      makeAgent(registry, () => Promise.reject(thrown), audit).act(request)
    )
    expect(refused?.code).toBe(CoreErrorCode.AGENT_ACTION_DENIED)
    expect(crashed?.code).toBe(CoreErrorCode.AGENT_ACTION_DENIED)
    expect(crashed?.cause).toBe(thrown)
    expect(runs).toEqual([])
    expect(audit.map((r) => r.outcome)).toEqual(['denied', 'denied'])
  })

  it('reports a failed handler with the original error on cause', async () => {
    const { registry } = pageRegistry()
    /** Audit records. */
    const audit: IAgentAuditRecord[] = []
    /** Failure. */
    const error = await failure(
      makeAgent(registry, () => true, audit).act({ address: 'node:orders/delete', event: 'press' })
    )
    expect(error?.code).toBe(CoreErrorCode.AGENT_ACTION_FAILED)
    expect(error?.cause).toEqual(new Error('boom'))
    expect(audit.map((r) => [r.outcome, r.code])).toEqual([
      ['failed', CoreErrorCode.AGENT_ACTION_FAILED]
    ])
  })

  it('treats a registered node that is not in the document as unknown', async () => {
    const { registry } = pageRegistry()
    registry.register({
      address: 'node:orders/hidden',
      part: 'shadcn:button',
      events: { press: { kind: 'write', run: (detail) => void runs.push(detail) } },
      element: () => document.createElement('button')
    })
    registry.register({
      address: 'node:orders/unrendered',
      part: 'shadcn:button',
      events: { press: { kind: 'write', run: (detail) => void runs.push(detail) } },
      element: () => null
    })
    /** Audit records. */
    const audit: IAgentAuditRecord[] = []
    /** Agent under test. */
    const agent = makeAgent(registry, () => true, audit)
    /** Refusal of the detached node. */
    const detached = await failure(agent.act({ address: 'node:orders/hidden', event: 'press' }))
    /** Refusal of the node without an element. */
    const missing = await failure(agent.act({ address: 'node:orders/unrendered', event: 'press' }))
    expect(detached?.code).toBe(CoreErrorCode.AGENT_TARGET_UNKNOWN)
    expect(missing?.code).toBe(CoreErrorCode.AGENT_TARGET_UNKNOWN)
    expect(runs).toEqual([])
  })

  it('treats a target unmounted during authorization as unknown', async () => {
    const { registry, offAdvance } = pageRegistry()
    /** Audit records. */
    const audit: IAgentAuditRecord[] = []
    /** Authorize that unmounts the target before answering. */
    const agent = makeAgent(
      registry,
      () => {
        offAdvance()
        return true
      },
      audit
    )
    /** Failure. */
    const error = await failure(
      agent.act({ address: 'node:orders/advance', itemIndex: 0, event: 'press' })
    )
    expect(error?.code).toBe(CoreErrorCode.AGENT_TARGET_UNKNOWN)
    expect(runs).toEqual([])
  })

  it('keeps the outcome and reports the error when the audit function throws', async () => {
    const { registry } = pageRegistry()
    /** Reported errors. */
    const reported: unknown[] = []
    /** Stops listening. */
    const off = onRuntimeError((error) => reported.push(error))
    /** Audit failure. */
    const auditError = new Error('audit down')
    /** Agent whose audit throws. */
    const agent = new PageAgent({
      agent: 'ops-bot',
      registry,
      authorize: () => true,
      audit: () => {
        throw auditError
      }
    })
    await agent.act({ address: 'node:orders/advance', itemIndex: 0, event: 'press' })
    off()
    expect(runs).toEqual([undefined])
    expect(reported).toContain(auditError)
  })
})
