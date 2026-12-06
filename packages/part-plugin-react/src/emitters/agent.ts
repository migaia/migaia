/**
 * Agent layer emitter: a node that declares `agent` registers with the end-user agent registry
 * through one `useAgentTarget(obsRef, …)` call, in production builds too. The call carries the node
 * address, its row inside a list template, the part, the description and each declared event's kind
 * with the handler the events layer generated for it.
 */
import { agentEventsOf, isI18nRef, nodeKey, type IPageNode } from '@migaia/part-host'
import {
  ident,
  RUNTIME_REACT,
  spec,
  type ILayerEmitter,
  type INodeEmitState,
  type IPageEmitCtx
} from '../layer-emitter.ts'
import { handlerProp } from './events.ts'

/** Event names that can stand as bare object keys in emitted code. */
const BARE_KEY = /^[A-Za-z_$][\w$]*$/

/** Object key for event `name`: bare when it is an identifier, quoted otherwise. */
function eventKey(name: string): string {
  return BARE_KEY.test(name) ? name : JSON.stringify(name)
}

/** Address the node is registered under; layout regions use their owner's page and node id. */
function agentAddress(ctx: IPageEmitCtx, node: IPageNode): string {
  /** Owner of a node the page does not own itself. */
  const owner = ctx.layoutPlan?.owners.get(node.id)
  return owner === undefined ? nodeKey(ctx.page.id, node.id) : nodeKey(owner.page, owner.node)
}

/** Expression of the node's description, or undefined when it has none. */
function describeExpr(state: INodeEmitState, node: IPageNode): string | undefined {
  /** Declared description. */
  const describe: unknown = node.agent?.describe
  if (typeof describe === 'string') return JSON.stringify(describe)
  if (!isI18nRef(describe)) return undefined
  state.needT = true
  /** Interpolation arguments of the translation. */
  const args = describe.args === undefined ? '' : `, ${JSON.stringify(describe.args)}`
  return `t(${JSON.stringify(describe.$t)}${args})`
}

/** Emits the `useAgentTarget` registration of a node with valid declared events. */
function emitAgentTarget(ctx: IPageEmitCtx, state: INodeEmitState, node: IPageNode): void {
  /** Declared events with their kinds. */
  const events = agentEventsOf(node)
  if (events === undefined) return
  state.needsObserverRef = true
  ctx.imports.add(spec(ctx.file, RUNTIME_REACT), 'useAgentTarget')
  /** Fields of the registration, in emitted order. */
  const fields = [`address: ${JSON.stringify(agentAddress(ctx, node))}`]
  if (state.inTemplate) fields.push('itemIndex: itemIndex')
  fields.push(`part: ${JSON.stringify(node.part)}`)
  /** Description expression. */
  const describe = describeExpr(state, node)
  if (describe !== undefined) fields.push(`describe: ${describe}`)
  /** Event entries pointing at the generated handlers. */
  const entries = events.map(
    (e) =>
      `${eventKey(e.event)}: { kind: ${JSON.stringify(e.kind)}, run: ${ident(handlerProp(e.event))} }`
  )
  fields.push(`events: { ${entries.join(', ')} }`)
  state.lines.push(`  useAgentTarget(obsRef, { ${fields.join(', ')} })`)
}

/** Layer that registers agent-declared nodes; runs after the events layer defines the handlers. */
export const agentLayerEmitter: ILayerEmitter = {
  name: 'agent',
  emit: (ctx, state, node) => emitAgentTarget(ctx, state, node)
}
