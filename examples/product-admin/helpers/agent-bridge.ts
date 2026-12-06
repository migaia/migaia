/**
 * Demo bridge for end-user agents. When the address carries `?agent=demo`, startup puts
 * `window.partAgent` on the page so an assistant embedded by the host page (or a test) can create a
 * `PageAgent` with its own `authorize` and `audit` functions. Without the opt-in nothing is
 * exposed. The agent itself only sees nodes the pages declare with `agent`.
 */
import { defineHelper } from '@migaia/part-host'
import { PageAgent, type IPageAgentOptions } from '@migaia/part-runtime'

/** Query parameter that opts the page in to the demo bridge. */
const AGENT_QUERY = 'agent'

/** Value of `AGENT_QUERY` that installs the bridge. */
const AGENT_DEMO = 'demo'

/** What the bridge puts on `window.partAgent`. */
export type IAgentBridge = {
  /** Creates an agent over the page's declared nodes; both checks are required. */
  readonly create: (options: IAgentBridgeOptions) => PageAgent
}

/** Options a bridge caller passes; the shared registry of generated pages is always used. */
export type IAgentBridgeOptions = Omit<IPageAgentOptions, 'registry'>

/** Creates a page agent over the shared registry. */
function createAgent(options: IAgentBridgeOptions): PageAgent {
  return new PageAgent({ agent: options.agent, authorize: options.authorize, audit: options.audit })
}

/** Boot hook: installs `window.partAgent` when the page address opts in with `?agent=demo`. */
export function installAgentBridge(): void {
  if (new URLSearchParams(globalThis.location?.search).get(AGENT_QUERY) !== AGENT_DEMO) return
  /** Bridge exposed to the host page. */
  const bridge: IAgentBridge = { create: createAgent }
  ;(globalThis as { partAgent?: IAgentBridge }).partAgent = bridge
}

export default defineHelper({})
