/**
 * End-user agents on built pages. Generated code registers every node a page hands to agents
 * (`agent` in the page JSON) in an `AgentRegistry`; a host app gives its agent a `PageAgent`, which
 * lists those nodes (`snapshot`) and runs one of their declared events (`act`). Every call asks the
 * host's `authorize` function first and writes one record to the host's `audit` function; nothing
 * runs by default.
 */
import { CORE_ERROR_SOURCE, CoreErrorCode, reportError, type ICodedError } from './error-code.ts'
import { AgentRole, AgentText } from './agent-text.ts'
import { coreErrorText } from './text.ts'

/**
 * Kind of an agent action, fixed at build time from the event's steps: `write` when they call an
 * effect or resource or change a store, `ui` when they only change the interface (navigation,
 * dialogs, theme).
 */
export const AgentActionKind = {
  /** Changes only the interface. */
  ui: 'ui',
  /** Calls an effect or resource or changes a store. */
  write: 'write'
} as const

/** Kind of an agent action. */
export type AgentActionKind = keyof typeof AgentActionKind

/** One event a node hands to agents: its kind and the generated handler. */
export type IAgentEvent = {
  readonly kind: AgentActionKind
  readonly run: (detail?: unknown) => Promise<void> | void
}

/** One registered node: where it is, what it is, and which events agents may trigger. */
export type IAgentTarget = {
  /** Canonical node address (`node:<page>/<node>`). */
  readonly address: string
  /** Row of a node rendered inside a list template. */
  readonly itemIndex?: number
  readonly part: string
  /** Sentence shown to agents about what the node does. */
  readonly describe?: string
  readonly events: Readonly<Record<string, IAgentEvent>>
  /** Outer element of the node, or null when it is not rendered. */
  readonly element: () => Element | null
}

/** Question put to the host's `authorize` function before a snapshot or an action. */
export type IAgentRequest =
  | { readonly op: 'snapshot'; readonly agent: string }
  | {
      readonly op: 'act'
      readonly agent: string
      readonly address: string
      readonly itemIndex?: number
      readonly event: string
      readonly kind: AgentActionKind
    }

/** One audit record; `code` is set when the outcome is not `ok`. */
export type IAgentAuditRecord = {
  readonly at: string
  readonly agent: string
  readonly op: 'snapshot' | 'act'
  readonly address?: string
  readonly itemIndex?: number
  readonly event?: string
  readonly kind?: AgentActionKind
  readonly outcome: 'ok' | 'denied' | 'failed'
  readonly code?: string
}

/** Settings of a `PageAgent`; `authorize` and `audit` are required so nothing runs unchecked. */
export type IPageAgentOptions = {
  /** Name of the agent, passed to `authorize` and written to every audit record. */
  readonly agent: string
  readonly authorize: (request: IAgentRequest) => boolean | Promise<boolean>
  readonly audit: (record: IAgentAuditRecord) => void
  /** Registry to read; the shared `agentRegistry` by default. */
  readonly registry?: AgentRegistry
}

/** One action an agent may take on a node. */
export type IAgentSnapshotAction = { readonly event: string; readonly kind: AgentActionKind }

/** One node as an agent sees it. */
export type IAgentSnapshotNode = {
  readonly address: string
  readonly itemIndex?: number
  readonly part: string
  readonly role?: string
  readonly name: string
  readonly value?: string
  readonly disabled: boolean
  readonly describe?: string
  readonly actions: readonly IAgentSnapshotAction[]
}

/** What `snapshot` returns: the nodes and one text line per node. */
export type IAgentSnapshot = {
  readonly nodes: readonly IAgentSnapshotNode[]
  readonly text: string
}

/** What an agent asks `act` to do. */
export type IAgentActRequest = {
  readonly address: string
  readonly itemIndex?: number
  readonly event: string
  readonly detail?: unknown
}

/** Registry key of a node row: the address, plus the row inside a list template. */
function targetKey(address: string, itemIndex: number | undefined): string {
  return itemIndex === undefined ? address : `${address}#${itemIndex}`
}

/** Mounted agent targets of the pages on screen, in registration order. */
export class AgentRegistry {
  /** Targets by address and row; a Map keeps registration order. */
  readonly #targets = new Map<string, IAgentTarget>()

  /**
   * Adds `target`, replacing one at the same address and row. Returns its unregister function,
   * which removes only this registration and may be called more than once.
   */
  register(target: IAgentTarget): () => void {
    /** Key of the target. */
    const key = targetKey(target.address, target.itemIndex)
    this.#targets.set(key, target)
    return () => this.#unregister(key, target)
  }

  /** The target at `address` and row `itemIndex`, if mounted. */
  find(address: string, itemIndex?: number): IAgentTarget | undefined {
    return this.#targets.get(targetKey(address, itemIndex))
  }

  /** Every mounted target in registration order. */
  list(): IAgentTarget[] {
    return [...this.#targets.values()]
  }

  /** Removes `target` when it is still the registration at `key`. */
  #unregister(key: string, target: IAgentTarget): void {
    if (this.#targets.get(key) === target) this.#targets.delete(key)
  }
}

/** Registry shared by generated pages and the default `PageAgent`. */
export const agentRegistry = new AgentRegistry()

/** Coded agent error with `message` and an optional `cause`. */
function agentError(code: CoreErrorCode, message: string, cause?: unknown): ICodedError {
  /** Native error. */
  const error = cause === undefined ? new Error(message) : new Error(message, { cause })
  return Object.assign(error, { source: CORE_ERROR_SOURCE, code })
}

/** Element that names the node: the outer element, or its first child when it is a plain wrapper. */
function namingElement(element: Element): Element {
  if (element.hasAttribute('role') || !AgentText.wrapperTags.has(element.tagName)) return element
  return element.firstElementChild ?? element
}

/** Role of `element`: its `role` attribute, else the role its tag implies. */
function roleOf(element: Element): string | undefined {
  /** Declared role. */
  const declared = element.getAttribute('role')
  if (declared !== null) return declared
  if (element.tagName === 'INPUT') {
    return (element as HTMLInputElement).type === 'checkbox'
      ? AgentRole.checkbox
      : AgentRole.textbox
  }
  if (element.tagName === 'A') return element.hasAttribute('href') ? AgentRole.link : undefined
  return AgentText.tagRoles[element.tagName]
}

/** Accessible name of `element`: `aria-label`, else its trimmed text, else its placeholder. */
function nameOf(element: Element): string {
  /** Label, text or placeholder. */
  const raw =
    element.getAttribute('aria-label') ??
    (element.textContent?.trim() || element.getAttribute('placeholder') || '')
  return raw.replace(/\s+/g, ' ').trim().slice(0, AgentText.maxNameLength)
}

/** Current value of a form element, else undefined. */
function valueOf(element: Element): string | undefined {
  return AgentText.valueTags.has(element.tagName) ? (element as HTMLInputElement).value : undefined
}

/** Whether `element` is disabled natively or by `aria-disabled`. */
function isDisabled(element: Element): boolean {
  return (
    (element as HTMLButtonElement).disabled === true ||
    element.getAttribute('aria-disabled') === 'true'
  )
}

/** Snapshot entry of `target`, or undefined when its element is not in the document. */
function snapshotNode(target: IAgentTarget): IAgentSnapshotNode | undefined {
  /** Outer element. */
  const outer = target.element()
  if (outer === null || !outer.isConnected) return undefined
  /** Element that names the node. */
  const element = namingElement(outer)
  /** Role, if any. */
  const role = roleOf(element)
  /** Value, if any. */
  const value = valueOf(element)
  return {
    address: target.address,
    ...(target.itemIndex === undefined ? {} : { itemIndex: target.itemIndex }),
    part: target.part,
    ...(role === undefined ? {} : { role }),
    name: nameOf(element),
    ...(value === undefined ? {} : { value }),
    disabled: isDisabled(element),
    ...(target.describe === undefined ? {} : { describe: target.describe }),
    actions: Object.entries(target.events).map(([event, e]) => ({ event, kind: e.kind }))
  }
}

/** One text line of `node` for agents that read plain text. */
function snapshotLine(node: IAgentSnapshotNode): string {
  /** Address with row. */
  const at = targetKey(node.address, node.itemIndex)
  /** Line parts in order. */
  const parts = [`[${at}]`]
  if (node.role !== undefined) parts.push(node.role)
  parts.push(JSON.stringify(node.name))
  if (node.value !== undefined) parts.push(`= ${node.value}`)
  if (node.disabled) parts.push(AgentText.disabledMark)
  parts.push(
    `${AgentText.actionsLabel} ${node.actions.map((a) => `${a.event}(${a.kind})`).join(', ')}`
  )
  if (node.describe !== undefined) parts.push(`— ${node.describe}`)
  return parts.join(' ')
}

/** A host app's handle for one end-user agent on the pages on screen. */
export class PageAgent {
  /** Settings given by the host app. */
  readonly #options: IPageAgentOptions
  /** Registry read by this agent. */
  readonly #registry: AgentRegistry

  /** Binds the agent to the host's authorize and audit functions. */
  constructor(options: IPageAgentOptions) {
    this.#options = options
    this.#registry = options.registry ?? agentRegistry
  }

  /**
   * Lists the declared nodes on screen. Throws `AGENT_ACTION_DENIED` when `authorize` refuses or
   * throws (its error on `cause`). Writes one audit record either way.
   */
  async snapshot(): Promise<IAgentSnapshot> {
    /** Authorization failure, if any. */
    const denied = await this.#authorize({ op: 'snapshot', agent: this.#options.agent })
    if (denied !== undefined) {
      this.#audit({ op: 'snapshot', outcome: 'denied', code: denied.code })
      throw denied
    }
    /** Nodes in the document. */
    const nodes: IAgentSnapshotNode[] = []
    for (const target of this.#registry.list()) {
      /** Entry of the target. */
      const node = snapshotNode(target)
      if (node !== undefined) nodes.push(node)
    }
    this.#audit({ op: 'snapshot', outcome: 'ok' })
    return { nodes, text: nodes.map(snapshotLine).join('\n') }
  }

  /**
   * Runs one declared event of one node through its generated handler. Checks the target, the event
   * and the disabled state, asks `authorize`, then runs; each refusal or failure throws a coded
   * error and every outcome writes one audit record.
   */
  async act(request: IAgentActRequest): Promise<void> {
    /** Target, event and kind, or the refusal. */
    const checked = this.#check(request)
    if (checked instanceof Error) {
      this.#auditAct(request, undefined, checked)
      throw checked
    }
    /** Authorization failure, if any. */
    const denied = await this.#authorize({
      op: 'act',
      agent: this.#options.agent,
      address: request.address,
      ...(request.itemIndex === undefined ? {} : { itemIndex: request.itemIndex }),
      event: request.event,
      kind: checked.kind
    })
    // The node may have unmounted while authorize ran; only a still-mounted handler runs.
    /** Event after authorization. */
    const current = denied ?? this.#check(request)
    if (current instanceof Error) {
      this.#auditAct(request, checked.kind, current)
      throw current
    }
    try {
      await current.run(request.detail)
    } catch (error) {
      /** Failure of the handler, original on `cause`. */
      const failed = agentError(
        CoreErrorCode.AGENT_ACTION_FAILED,
        coreErrorText.agentActionFailed(request.address, request.event),
        error
      )
      this.#auditAct(request, checked.kind, failed)
      throw failed
    }
    this.#auditAct(request, checked.kind, undefined)
  }

  /** The declared, enabled event of `request`, or the coded refusal. */
  #check(request: IAgentActRequest): IAgentEvent | ICodedError {
    /** Mounted target. */
    const target = this.#registry.find(request.address, request.itemIndex)
    /** Outer element; a node the page does not show is unknown, as in a snapshot. */
    const element = target?.element() ?? null
    if (target === undefined || element === null || !element.isConnected)
      return agentError(
        CoreErrorCode.AGENT_TARGET_UNKNOWN,
        coreErrorText.agentTargetUnknown(targetKey(request.address, request.itemIndex))
      )
    /** Declared event. */
    const event = Object.hasOwn(target.events, request.event)
      ? target.events[request.event]
      : undefined
    if (event === undefined)
      return agentError(
        CoreErrorCode.AGENT_ACTION_UNTRUSTED,
        coreErrorText.agentActionUntrusted(request.address, request.event)
      )
    if (isDisabled(namingElement(element)))
      return agentError(
        CoreErrorCode.AGENT_ACTION_DENIED,
        coreErrorText.agentActionDenied(request.address, request.event)
      )
    return event
  }

  /** Asks `authorize`; returns the coded refusal, or undefined when allowed. */
  async #authorize(request: IAgentRequest): Promise<ICodedError | undefined> {
    /** Subject named in the refusal. */
    const subject = request.op === 'act' ? request.address : AgentText.snapshotSubject
    /** Event named in the refusal. */
    const event = request.op === 'act' ? request.event : AgentText.snapshotSubject
    try {
      if (await this.#options.authorize(request)) return undefined
      return agentError(
        CoreErrorCode.AGENT_ACTION_DENIED,
        coreErrorText.agentActionDenied(subject, event)
      )
    } catch (error) {
      return agentError(
        CoreErrorCode.AGENT_ACTION_DENIED,
        coreErrorText.agentActionDenied(subject, event),
        error
      )
    }
  }

  /** Audits one `act` with its outcome from `error`. */
  #auditAct(
    request: IAgentActRequest,
    kind: AgentActionKind | undefined,
    error: ICodedError | undefined
  ): void {
    this.#audit({
      op: 'act',
      address: request.address,
      ...(request.itemIndex === undefined ? {} : { itemIndex: request.itemIndex }),
      event: request.event,
      ...(kind === undefined ? {} : { kind }),
      outcome: outcomeOf(error),
      ...(error === undefined ? {} : { code: error.code })
    })
  }

  /** Writes one audit record; an audit function that throws is reported, not rethrown. */
  #audit(record: Omit<IAgentAuditRecord, 'at' | 'agent'>): void {
    try {
      this.#options.audit({ at: new Date().toISOString(), agent: this.#options.agent, ...record })
    } catch (error) {
      reportError(error)
    }
  }
}

/** Audit outcome of an `act` that ended with `error`. */
function outcomeOf(error: ICodedError | undefined): IAgentAuditRecord['outcome'] {
  if (error === undefined) return 'ok'
  return error.code === CoreErrorCode.AGENT_ACTION_DENIED ||
    error.code === CoreErrorCode.AGENT_ACTION_UNTRUSTED
    ? 'denied'
    : 'failed'
}
