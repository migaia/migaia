/**
 * End-user agent declarations on page nodes (`agent: { events, describe }`): the contract check
 * (`AGENT_EVENT_INVALID`) and the kind of each declared event. A kind is `write` when the event's
 * steps call an effect or resource, change a store or submit a form, anywhere in their branches;
 * `ui` otherwise. The graph and the React target read both.
 */
import type { IFinding } from './check.ts'
import { HostErrorCode } from './error-code.ts'
import { childNodesOf } from './page-tree.ts'
import type { IEventChain, IPage, IPageNode, IStep } from './scan.ts'
import { agentRuleText, hostErrorText } from './text.ts'

/** Kind of an agent action: `write` changes data, `ui` changes only the interface. */
export type IAgentEventKind = 'ui' | 'write'

/** One declared event with its kind, as the graph and generated code carry it. */
export type IAgentEventEntry = { readonly event: string; readonly kind: IAgentEventKind }

/** Step keys that change data; a step holding any of them makes the event a write. */
const WRITE_STEP_KEYS = [
  'effect',
  'resource',
  'set',
  'patch',
  'dispatch',
  'transaction',
  'submitForm',
  'into'
] as const

/** True when `step` or any step in its branches changes data. */
function stepWrites(step: IStep): boolean {
  /** Step fields by name. */
  const fields = step as Readonly<Record<string, unknown>>
  // Fixed list of eight step keys, bounded by WRITE_STEP_KEYS.
  for (const key of WRITE_STEP_KEYS) if (fields[key] !== undefined) return true
  if (step.then !== undefined && stepsWrite(step.then)) return true
  if (step.else !== undefined && stepsWrite(step.else)) return true
  for (const clause of step.catch ?? []) if (stepsWrite(clause.steps)) return true
  /** Parallel group of an `all` step. */
  const all = fields.all as readonly IStep[] | undefined
  return all !== undefined && stepsWrite(all)
}

/** True when any step of `steps` changes data. */
function stepsWrite(steps: readonly IStep[]): boolean {
  for (const step of steps) if (stepWrites(step)) return true
  return false
}

/** Kind of event `chain`; a string chain names an effect and always writes. */
export function agentEventKind(chain: string | IEventChain): IAgentEventKind {
  if (typeof chain === 'string') return 'write'
  return stepsWrite(chain.steps) ? 'write' : 'ui'
}

/** Declared events of `node` with their kinds, or undefined when it declares none or is invalid. */
export function agentEventsOf(node: IPageNode): IAgentEventEntry[] | undefined {
  /** Declared events. */
  const events = node.agent?.events
  if (!Array.isArray(events)) return undefined
  /** Entries for events the node handles. */
  const out: IAgentEventEntry[] = []
  /** Events already listed, so a repeated name yields one entry. */
  const seen = new Set<string>()
  for (const event of events) {
    /** Chain of the event. */
    const chain =
      typeof event === 'string' && node.on !== undefined && Object.hasOwn(node.on, event)
        ? node.on[event]
        : undefined
    if (chain === undefined || seen.has(event)) continue
    seen.add(event)
    out.push({ event, kind: agentEventKind(chain) })
  }
  return out.length === 0 ? undefined : out
}

/** Problem of `node.agent`, or undefined when valid or absent. */
function agentProblem(node: IPageNode): string | undefined {
  /** Declaration. */
  const agent = node.agent as { events?: unknown; describe?: unknown } | undefined
  if (agent === undefined) return undefined
  /** Declared events. */
  const events = agent.events
  if (!Array.isArray(events) || events.length === 0 || !events.every((e) => typeof e === 'string'))
    return agentRuleText.eventsList
  if (new Set(events).size !== events.length) return agentRuleText.eventsList
  for (const event of events as string[])
    if (node.on === undefined || !Object.hasOwn(node.on, event))
      return agentRuleText.eventNotHandled(event)
  /** Description. */
  const describe = agent.describe
  if (
    describe !== undefined &&
    typeof describe !== 'string' &&
    !(
      typeof describe === 'object' &&
      describe !== null &&
      typeof (describe as { $t?: unknown }).$t === 'string'
    )
  )
    return agentRuleText.describeShape
  return undefined
}

/** Reports every invalid `agent` declaration under `node`. */
function checkNodeAgents(page: IPage, node: IPageNode, findings: IFinding[]): void {
  /** Problem of this node. */
  const problem = agentProblem(node)
  if (problem !== undefined)
    findings.push({
      level: 'error',
      path: page.path,
      code: HostErrorCode.AGENT_EVENT_INVALID,
      message: `[${HostErrorCode.AGENT_EVENT_INVALID}] ${hostErrorText.agentEventInvalid(node.id, problem)}`
    })
  for (const child of childNodesOf(node)) checkNodeAgents(page, child, findings)
}

/** Reports every invalid page node `agent` declaration of `page`. */
export function checkPageAgents(page: IPage, findings: IFinding[]): void {
  checkNodeAgents(page, page.root, findings)
}
